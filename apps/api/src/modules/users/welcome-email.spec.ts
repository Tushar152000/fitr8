import { describe, expect, it } from "vitest";
import { firstName, welcomeEmail } from "./welcome-email.js";

const base = { name: "Asha Verma", email: "asha@example.com", publicUrl: "https://www.fitr8.com/" };

describe("welcome email", () => {
  it("greets by first name, or 'there'", () => {
    expect(firstName("Asha Verma")).toBe("Asha");
    expect(firstName("  ")).toBe("there");
    expect(firstName(null)).toBe("there");
    const mail = welcomeEmail(base);
    expect(mail.subject).toBe("Welcome to FITR8, Asha 👋");
    expect(mail.text.startsWith("Hi Asha,")).toBe(true);
  });

  it("invites them to build their plan, linking to the web app", () => {
    const mail = welcomeEmail(base);
    expect(mail.text).toContain("Your account is ready.");
    expect(mail.text).toContain("Build my plan: https://www.fitr8.com/home");
    expect(mail.html).toContain('href="https://www.fitr8.com/home"');
    expect(mail.html).toContain('href="https://www.fitr8.com/privacy"');
    expect(mail.html).toContain(">fitr8.com</a>");
    // No "coming soon" any more: the callout sends people to the site to get the app.
    expect(mail.text).not.toMatch(/coming soon/i);
    expect(mail.html).not.toMatch(/coming soon/i);
    expect(mail.text).toContain("Download it for iPhone or Android from https://www.fitr8.com.");
  });

  it("uses the app's black, olive and lime colours, not the old purple", () => {
    const { html } = welcomeEmail(base);
    expect(html).not.toContain("#8116e0");
    expect(html).toContain("#718b00");
    expect(html).toContain("#c2e04a");
  });

  it("escapes HTML in the name", () => {
    const html = welcomeEmail({ ...base, name: "<b>x</b>" }).html;
    expect(html).toContain("Welcome to FITR8, &lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
  });
});
