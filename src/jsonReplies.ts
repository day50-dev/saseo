// A reply read as data that turns out to be a web page (a proxy's error page, or the app's own page for an address the
// server doesn't know) used to fail as "Unexpected token '<'", with no word of where. Every read of a reply as JSON
// goes through here: such a failure names the address and its status, in the error and in the console.
export function nameBadJsonReplies(): void {
  Response.prototype.json = async function (this: Response) {
    const text = await this.text();
    try {
      return JSON.parse(text);
    } catch {
      let where = this.url;
      try {
        const u = new URL(this.url);
        where = u.origin === location.origin ? u.pathname : this.url;
      } catch {}
      console.error(`Not JSON from ${this.url || "(unknown address)"}: HTTP ${this.status} ${this.headers.get("content-type") ?? ""}`, text.slice(0, 300));
      const page = /^\s*</.test(text);
      throw new Error(`${where || "The server"} answered ${this.status} with ${page ? "a web page" : "something"} instead of data`);
    }
  };
}
