#!/usr/bin/env node
// No template puts a partial's result straight into a `with` (`partial`, `partialCached` or
// `partials.*`, in parentheses or after `:=`). Since 0.154 Hugo turns that form into a partial
// decorator, which fails in the partials behind the guest fragment, so a build shows it only
// when a guest document reaches them (AGENTS.md, the board's contract). Every file under
// layouts/ and every .html file under assets/ is read whole, so an action that runs over
// several lines is found too; each find is named by the line its {{ is on.
//
// run.cjs's check 7 calls scan(). Run directly, as CI's gate, it needs no browser and nothing
// installed: it prints each find and exits with 1 if there is one.
"use strict";
const fs = require("fs");
const path = require("path");

const REPO = path.resolve(__dirname, "../..");
const FORM = /\{\{-?\s*(?:else\s+)?with\b\s*(?:\$\w+\s*:?=\s*)?(?:\(\s*)*(?:partial|partialCached|partials\.\w+)\b/g;

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// every place a template writes the form, as "file:line" from the repository's root
function scan() {
  return [...files(path.join(REPO, "layouts")), ...files(path.join(REPO, "assets")).filter((f) => f.endsWith(".html"))]
    .flatMap((f) => {
      const text = fs.readFileSync(f, "utf8");
      return [...text.matchAll(FORM)].map((m) => `${path.relative(REPO, f)}:${text.slice(0, m.index).split("\n").length}`);
    });
}

module.exports = { scan };

if (require.main === module) {
  const found = scan();
  if (found.length) {
    console.log(`FAIL a template puts a partial's result straight into \`with\` (AGENTS.md, the board's contract):\n${found.map((f) => `  ${f}`).join("\n")}`);
    process.exit(1);
  }
  console.log("ok   no template writes {{ with partial … }}");
}
