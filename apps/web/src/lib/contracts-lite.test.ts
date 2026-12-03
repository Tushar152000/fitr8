import * as contracts from "@fitr8/contracts";
import { describe, expect, it } from "vitest";
import * as lite from "./contracts-lite";

describe("contracts-lite mirrors @fitr8/contracts", () => {
  it("has the same limits", () => {
    expect(lite.SUPPORT_MESSAGE_MAX).toBe(contracts.SUPPORT_MESSAGE_MAX);
    expect(lite.SUPPORT_HISTORY_MAX).toBe(contracts.SUPPORT_HISTORY_MAX);
    expect(lite.CONTACT_MESSAGE_MAX).toBe(contracts.CONTACT_MESSAGE_MAX);
  });

  it("has the same WhatsApp icon and link", () => {
    expect(lite.WHATSAPP_ICON).toEqual(contracts.WHATSAPP_ICON);
    expect(lite.whatsappSupportUrl()).toBe(contracts.whatsappSupportUrl());
    expect(lite.whatsappSupportUrl("Hi & bye?")).toBe(contracts.whatsappSupportUrl("Hi & bye?"));
  });
});
