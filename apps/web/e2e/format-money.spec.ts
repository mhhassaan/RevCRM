import { expect, test } from "@playwright/test";
import { formatMoney } from "../lib/format";

// No browser needed: formatMoney is a plain function.
test.describe("formatMoney", () => {
  test("shows cents only when the amount has them", () => {
    expect(formatMoney(1234.5)).toBe("$1,234.50");
    expect(formatMoney(1234.56)).toBe("$1,234.56");
    expect(formatMoney(0.05)).toBe("$0.05");
    expect(formatMoney(1235)).toBe("$1,235");
    expect(formatMoney(1235.0)).toBe("$1,235");
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(9_999_999_999.99)).toBe("$9,999,999,999.99");
  });

  test("float noise does not invent cents", () => {
    expect(formatMoney(0.1 + 0.2 + 99.7)).toBe("$100");
    expect(formatMoney(1234.499999999)).toBe("$1,234.50");
  });
});
