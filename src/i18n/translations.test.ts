import { expect, it } from "vitest";
import en from "./en.json";
import gu from "./gu.json";

function placeholders(copy: object) {
  const result: Record<string, string[]> = {};
  function visit(section: object, path: string) {
    for (const [key, value] of Object.entries(section)) {
      const name = path + key;
      if (typeof value === "string") {
        expect(value.trim(), name).not.toBe("");
        result[name] = (value.match(/{{\w+}}/g) ?? []).sort();
      } else {
        visit(value, name + ".");
      }
    }
  }
  visit(copy, "");
  return result;
}

it("provides Gujarati copy with the same placeholders as English", () => {
  expect(placeholders(gu)).toMatchObject(placeholders(en));
});

it("keeps Gujarati interface and mock copy free of English fallback text", () => {
  function check(value: unknown) {
    if (typeof value === "string") {
      expect(value.replace(/{{\w+}}/g, "")).not.toMatch(/[A-Za-z0-9]/);
    } else if (value && typeof value === "object") {
      Object.values(value).forEach(check);
    }
  }
  check(gu);
});
