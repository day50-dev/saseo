// A stand-in for Google's sign-in, Docs and Drive APIs, enough for Saseo to read, follow and write
// a doc. Docs are kept as paragraphs; indexes are counted as the Docs API counts them (body starts
// at 1, each paragraph ends in a newline).
import { createVerify, generateKeyPairSync, type KeyObject } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface FakePara {
  text: string;
  style?: string;
  bullet?: boolean;
}
interface FakeDoc {
  title: string;
  paras: FakePara[];
  rev: number;
  modified: string;
  by: string;
  canEdit: boolean;
  /** Saved versions, as Drive keeps them: the text and who saved it. */
  versions: { text: string; by: string; at: string }[];
  /** Refused to Saseo's account. */
  locked?: boolean;
}

const body = (req: IncomingMessage) => new Promise<string>((resolve) => {
  let s = "";
  req.on("data", (c) => (s += c));
  req.on("end", () => resolve(s));
});

const plain = (d: FakeDoc) => d.paras.map((p) => p.text).join("\n");

export async function fakeGoogle() {
  const docs = new Map<string, FakeDoc>();
  const writes: unknown[] = [];
  let publicKey: KeyObject | null = null;
  let clock = Date.parse("2026-11-29T10:00:00Z");
  const tick = () => new Date((clock += 60_000)).toISOString();

  /** The doc as the Docs API gives it, with indexes. */
  const docJson = (id: string, d: FakeDoc) => {
    let at = 1;
    const content = d.paras.map((p) => {
      const start = at;
      at += p.text.length + 1;
      return { startIndex: start, endIndex: at, paragraph: { elements: [{ textRun: { content: `${p.text}\n` } }], paragraphStyle: { namedStyleType: p.style ?? "NORMAL_TEXT" }, ...(p.bullet ? { bullet: { listId: "l" } } : {}) } };
    });
    return { documentId: id, title: d.title, revisionId: `r${d.rev}`, body: { content: [{ endIndex: 1, sectionBreak: {} }, ...content] } };
  };

  /** Applies insertText and paragraph styles to the paragraphs, as the Docs API would. */
  const apply = (d: FakeDoc, requests: Record<string, Record<string, unknown>>[]) => {
    for (const r of requests) {
      if (r.insertText) {
        const index = (r.insertText.location as { index: number }).index;
        const text = r.insertText.text as string;
        // Find the paragraph and offset of `index`.
        let at = 1;
        const k = d.paras.findIndex((p) => {
          const end = at + p.text.length;
          if (index >= at && index <= end) return true;
          at = end + 1;
          return false;
        });
        if (k < 0) throw new Error(`index ${index} out of range`);
        const p = d.paras[k];
        const off = index - at;
        const pieces = (p.text.slice(0, off) + text + p.text.slice(off)).split("\n");
        d.paras.splice(k, 1, ...pieces.map((t) => ({ ...p, text: t })));
      } else if (r.updateParagraphStyle || r.createParagraphBullets || r.deleteParagraphBullets) {
        const req = (r.updateParagraphStyle ?? r.createParagraphBullets ?? r.deleteParagraphBullets) as { range: { startIndex: number; endIndex: number }; paragraphStyle?: { namedStyleType: string } };
        let at = 1;
        for (const p of d.paras) {
          const start = at;
          at += p.text.length + 1;
          if (start < req.range.endIndex && at > req.range.startIndex) {
            if (r.updateParagraphStyle) p.style = req.paragraphStyle!.namedStyleType;
            if (r.createParagraphBullets) p.bullet = true;
            if (r.deleteParagraphBullets) p.bullet = false;
          }
        }
      }
    }
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x");
    const send = (status: number, value: unknown, type = "application/json") => {
      res.writeHead(status, { "content-type": type });
      res.end(type === "application/json" ? JSON.stringify(value) : String(value));
    };
    if (url.pathname === "/token") {
      const form = new URLSearchParams(await body(req));
      // A service account's signed request: signed with its key, for the right scopes.
      const [head, claim, sig] = (form.get("assertion") ?? "").split(".");
      const ok =
        form.get("grant_type") === "urn:ietf:params:oauth:grant-type:jwt-bearer" &&
        publicKey !== null &&
        createVerify("RSA-SHA256").update(`${head}.${claim}`).verify(publicKey, Buffer.from(sig ?? "", "base64url")) &&
        /auth\/documents/.test(JSON.parse(Buffer.from(claim, "base64url").toString()).scope);
      return ok ? send(200, { access_token: "fake-token", expires_in: 3600 }) : send(400, { error: "invalid_grant" });
    }
    if (req.headers.authorization !== "Bearer fake-token") return send(401, { error: "unauthenticated" });
    let m = url.pathname.match(/^\/docs\/documents\/([^/:]+)(:batchUpdate)?$/);
    if (m) {
      const d = docs.get(m[1]);
      if (!d) return send(404, { error: "not found" });
      if (d.locked) return send(403, { error: "forbidden" });
      if (!m[2]) return send(200, docJson(m[1], d));
      if (!d.canEdit) return send(403, { error: "read only" });
      const b = JSON.parse(await body(req));
      writes.push(b);
      apply(d, b.requests);
      d.rev++;
      d.modified = tick();
      d.by = "Saseo Bot";
      d.versions.push({ text: plain(d), by: d.by, at: d.modified });
      return send(200, { documentId: m[1] });
    }
    m = url.pathname.match(/^\/drive\/files\/([^/]+)(\/revisions)?$/);
    if (m) {
      const d = docs.get(m[1]);
      if (!d) return send(404, { error: "not found" });
      if (d.locked) return send(403, { error: "forbidden" });
      if (m[2]) {
        const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
        return send(200, { revisions: d.versions.map((v, i) => ({ id: String(i), modifiedTime: v.at, lastModifyingUser: { displayName: v.by }, exportLinks: { "text/plain": `${base}/export/${m![1]}/${i}` } })) });
      }
      return send(200, { modifiedTime: d.modified, lastModifyingUser: { displayName: d.by }, capabilities: { canEdit: d.canEdit } });
    }
    m = url.pathname.match(/^\/export\/([^/]+)\/(\d+)$/);
    if (m) return send(200, docs.get(m[1])?.versions[Number(m[2])]?.text ?? "", "text/plain");
    send(404, { error: "no such route" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  return {
    env: { GOOGLE_TOKEN_URL: `${base}/token`, GOOGLE_DOCS_API: `${base}/docs`, GOOGLE_DRIVE_API: `${base}/drive` },
    writes,
    /** Saseo's account, as a service account key file in the data folder. */
    account(dataDir: string, email = "saseo@saseo-docs.iam.gserviceaccount.com") {
      const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
      publicKey = pair.publicKey;
      const privateKey = pair.privateKey;
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(path.join(dataDir, "google-account.json"), JSON.stringify({ type: "service_account", client_email: email, private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }));
    },
    /** A doc, saved first by `by`. */
    add(id: string, title: string, paras: FakePara[], opts: { by?: string; canEdit?: boolean; locked?: boolean } = {}) {
      const at = tick();
      const d: FakeDoc = { title, paras: structuredClone(paras), rev: 1, modified: at, by: opts.by ?? "Olive", canEdit: opts.canEdit ?? true, versions: [], locked: opts.locked };
      d.versions.push({ text: plain(d), by: d.by, at });
      docs.set(id, d);
    },
    /** Someone else edits the doc. */
    edit(id: string, by: string, change: (paras: FakePara[]) => void) {
      const d = docs.get(id)!;
      change(d.paras);
      d.rev++;
      d.modified = tick();
      d.by = by;
      d.versions.push({ text: plain(d), by, at: d.modified });
    },
    doc: (id: string) => docs.get(id)!,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
