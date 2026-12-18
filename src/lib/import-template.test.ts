import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseBackup } from "./backup.ts";
import { buildImportTemplate } from "./import-template.ts";

describe("import template", () => {
  // The template is only useful if Import accepts it exactly as written.
  test("the worked example passes Import's checks", () => {
    const template = JSON.parse(JSON.stringify(buildImportTemplate()));
    const store = parseBackup(template);
    assert.equal(store.instruments.length, template.data.instruments.length);
    assert.equal(store.transactions.length, template.data.transactions.length);
    assert.equal(store.grants.length, template.data.grants.length);
    assert.equal(store.bonds?.length, template.data.bonds.length);
    assert.ok(store.dividendGoal, "the example goal should survive");
  });

  test("shows an example of every transaction type", () => {
    const types = new Set(buildImportTemplate().data.transactions.map((t) => t.type));
    for (const type of ["BUY", "SELL", "DIVIDEND", "RSU_VEST", "TAX_WITHHOLDING", "SPLIT", "FEE"]) {
      assert.ok(types.has(type as never), `missing an example ${type}`);
    }
  });

  test("documents every transaction field", () => {
    const guide = buildImportTemplate()._fieldGuide.transactions as Record<string, string>;
    for (const field of ["id", "type", "date", "instrumentId", "quantity", "price", "currency", "fxRate", "fee", "tax", "splitRatio", "grantId", "note"]) {
      assert.ok(guide[field], `no guide for ${field}`);
    }
  });
});
