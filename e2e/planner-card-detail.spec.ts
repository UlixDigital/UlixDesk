import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

const paragraphs = [
  "Hi Amy,",
  "The client reviewed the homepage draft this morning and is happy with the direction. They want the hero copy shortened, the pricing table moved above the testimonials, and the contact form to ask for a company name.",
  "Could you prepare the revised version before the Wednesday call? Please include the updated screenshots and a short note about what changed, so the account team can forward it without rewriting anything.",
  "The analytics access request is still open on their side. I will chase it and confirm once the invite arrives.",
  "Thanks,\nAda",
];
const fullBody = paragraphs.join("\n\n");
const emailHtml = paragraphs.map((text) => `<p>${text.replace("\n", "<br>")}</p>`).join("");

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("an emailed card shows a clipped preview and opens with the whole body", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  const user = await prisma.user.create({
    data: { email: "card-detail@ulix.test", name: "Cora Detail", role: "member", passwordHash: "unused" },
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: "Asia/Colombo" });
  try {
    await signIn(context, prisma, user.email);
    const page = await context.newPage();
    const errors = collectPageErrors(page);

    await page.goto("/planner");
    await page.getByRole("button", { name: "Switch boards" }).click();
    const boards = page.getByTestId("switch-boards-modal");
    await boards.getByRole("button", { name: "+ New board" }).click();
    await boards.getByLabel("Board title").fill("Mail to board");
    await boards.getByRole("button", { name: "Create board" }).click();
    await expect(page.getByRole("heading", { name: "Mail to board" })).toBeVisible();
    await page.getByRole("button", { name: "+ Add another list" }).click();
    await page.getByLabel("List title").fill("Amy");
    await page.getByRole("button", { name: "Add list" }).click();
    const list = page.locator("[data-list-title='Amy']");
    await expect(list).toBeVisible();

    const inbox = page.getByTestId("planner-inbox");
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
    await inbox.getByRole("button", { name: "Inbox settings" }).click();
    await page.getByRole("link", { name: "Connect Gmail account" }).click();
    await page.getByRole("link", { name: "anupa@ulixdigital.com" }).click();
    await expect(page).toHaveURL(/gmail=connected/);
    await inbox.getByTestId("inbox-sync").click();
    const mail = inbox.locator("article").filter({ hasText: "Ulix launch checklist" });
    await expect(mail).toBeVisible();
    await prisma.plannerInboxItem.updateMany({
      where: { userId: user.id, externalId: "ulix-primary-1" },
      data: { emailBody: emailHtml },
    });
    await mail.getByLabel("Move to board list").selectOption({ label: "Amy" });

    const card = list.locator("article").filter({ hasText: "Ulix launch checklist" });
    const preview = card.getByTestId("card-preview");
    await expect(preview).toHaveText(/^Hi Amy, The client reviewed.*…$/);
    expect((await preview.textContent())!.length).toBeLessThanOrEqual(101);
    expect((await prisma.plannerCard.findFirstOrThrow({ where: { createdById: user.id } })).shortDescription).toBe(fullBody);
    await page.getByRole("button", { name: "Inbox", exact: true }).click();

    await list.getByRole("button", { name: "+ Add a card" }).click();
    await list.getByLabel("Title").fill("Second card");
    await list.getByRole("button", { name: "Add a card" }).click();
    await expect(list.getByRole("heading", { name: "Second card" })).toBeVisible();

    const modal = page.getByTestId("card-detail-modal");
    const titles = list.locator("article h3");
    await card.getByRole("button", { name: "Mark card complete" }).click();
    await expect(card).toHaveAttribute("data-completed", "true");
    await expect(modal).toHaveCount(0);
    await card.getByRole("button", { name: "Mark card incomplete" }).click();
    await expect(card).toHaveAttribute("data-completed", "false");
    await card.getByRole("button", { name: "Move down" }).click();
    await expect(titles).toHaveText(["Second card", "Ulix launch checklist"]);
    await card.getByRole("button", { name: "Move up" }).click();
    await expect(titles).toHaveText(["Ulix launch checklist", "Second card"]);
    await card.getByRole("button", { name: "Move up" }).click({ force: true });
    await expect(modal).toHaveCount(0);
    await card.dragTo(list.getByRole("heading", { name: /Amy/ }));
    await expect(titles).toHaveText(["Second card", "Ulix launch checklist"]);
    await expect(modal).toHaveCount(0);

    const assertFullCard = async () => {
      await expect(modal.getByRole("heading", { name: "Ulix launch checklist" })).toBeVisible();
      expect(await modal.getByTestId("card-detail-description").textContent()).toBe(fullBody);
      await expect(modal.getByTestId("card-detail-description")).toHaveCSS("white-space", "pre-wrap");
      await expect(modal.getByTestId("card-detail-source")).toContainText("From Client Team <client@example.com>");
      // 09:15 UTC is 14:45 in Asia/Colombo.
      await expect(modal.getByTestId("card-detail-source")).toContainText("2:45");
      const gmail = modal.getByRole("link", { name: "Open in Gmail" });
      await expect(gmail).toHaveAttribute("href", /^https:\/\/mail\.google\.com\//);
      await expect(gmail).toHaveAttribute("rel", "noopener noreferrer");
    };

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await preview.click();
    await assertFullCard();
    await modal.getByRole("button", { name: "Mark card complete" }).click();
    await expect(card).toHaveAttribute("data-completed", "true");
    await expect(modal.getByRole("button", { name: "Mark card incomplete" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);

    await page.getByRole("button", { name: "Light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect
      .poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).themePreference)
      .toBe("light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await preview.click();
    await assertFullCard();
    await expect(modal.getByRole("dialog")).toHaveCSS("background-color", "rgb(255, 255, 255)");

    await modal.getByRole("button", { name: "Edit" }).click();
    const editor = page.getByTestId("card-edit-modal");
    await expect(editor.getByLabel("Description")).toHaveValue(fullBody);
    await editor.getByLabel("Description").fill(`${fullBody}\n\nReplied on Monday.`);
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor).toHaveCount(0);
    await preview.click();
    await expect(modal.getByTestId("card-detail-description")).toContainText("Replied on Monday.");
    await modal.getByRole("button", { name: "Delete" }).click();
    await expect(card).toHaveCount(0);
    await expect(modal).toHaveCount(0);

    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
