import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parse, stub } from "../../src/router.ts";

describe("share links carry the canvas's name", () => {
  test("a name becomes words for a link", () => {
    assert.equal(stub("arXiv 2506.13771: LittleBit: Ultra Low-Bit"), "arxiv-2506-13771-littlebit-ultra-low-bit");
    assert.equal(stub("Théorie des catégories"), "theorie-des-categories");
    assert.equal(stub("사서 노트"), "사서-노트");
    assert.equal(stub("!!!"), "");
    const long = stub("word ".repeat(40));
    assert.ok(long.length <= 60 && !long.endsWith("-"), long);
  });

  test("the name after the token is ignored when the link is opened", () => {
    assert.deepEqual(parse("/s/abc_123/yugoslavia"), { page: "join", token: "abc_123" });
    assert.deepEqual(parse("/s/abc_123/%EC%82%AC%EC%84%9C/"), { page: "join", token: "abc_123" });
    assert.deepEqual(parse("/s/abc_123"), { page: "join", token: "abc_123" });
  });
});
