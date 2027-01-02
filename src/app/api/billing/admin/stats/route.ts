import { billingRoute } from "@/server/billing/service";
import { billingAdmins } from "@/server/billing/rules";
import { prisma } from "@/server/db/client";

const SOON_DAYS = 7;

// GET → the billing manager's numbers: subscribers, who ends soon, this month's confirmed income, receipts waiting.
export async function GET() {
  return billingRoute(async () => {
    const now = new Date();
    // the month as it is in Egypt
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" });
    const subscribers = await prisma.user.findMany({
      where: { paidUntil: { gt: now }, NOT: { email: { in: billingAdmins() } } },
      select: { name: true, email: true, paidUntil: true },
      orderBy: { paidUntil: "asc" },
    });
    const recent = await prisma.paymentRequest.findMany({
      where: { status: "APPROVED", decidedAt: { gt: new Date(now.getTime() - 32 * 86_400_000) } },
      select: { amountEgp: true, decidedAt: true },
    });
    const income = recent.filter((p) => month.format(p.decidedAt!) === month.format(now)).reduce((s, p) => s + p.amountEgp, 0);
    const waiting = await prisma.paymentRequest.count({ where: { status: "PENDING" } });
    const soon = subscribers.filter((u) => u.paidUntil!.getTime() - now.getTime() <= SOON_DAYS * 86_400_000);
    return { subscribers: subscribers.length, soon, soonDays: SOON_DAYS, income, waiting };
  }, { admin: true });
}
