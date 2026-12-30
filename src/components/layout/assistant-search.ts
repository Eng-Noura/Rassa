// Free search over the written answers, in Arabic or English. It matches words, it does not understand: no AI, nothing leaves the app.
import { TOPICS } from "./assistant-data";

/** Words that mean the same thing. The first one names the group. Arabic is written the way normalise() leaves it. */
const SAME = [
  "add اضيف ضيف اضافه create new انشئ اعمل", "part قطعه بارت parts قطع", "pipe ماسوره مواسير pipes", "branch فرع تفريعه tee wye",
  "import استورد استيراد ارفع upload", "excel اكسل csv شيت template تمبلت", "dxf دكسف drawing رسمه رسومات",
  "nest نست nesting تعشيق ترتيب optimize", "plate لوح الواح صاج sheet", "bar قضيب قضبان عيدان 1d profile بروفيل كمر",
  "settings اعدادات الاعدادات ضبط spacing margin مسافه", "segment تقسيم اقسم قسم سيجمنت split كبيره", "manual يدوي بايدي",
  "export اصدر تصدير تنزيل نزل download", "delete امسح حذف مسحت محذوف deleted trash رجع استرجع undo recover", "edit عدل تعديل اغير change",
  "find ابحث دور الاقي search filter فلتر", "price سعر تسعير اسعر pricing تكلفه cost", "quotation عرض quote offer",
  "send ابعت ارسل ارسال share زميل colleague", "inbox وارد accept قبول reject رفض بعتلي sent", "project مشروع مشاريع projects",
  "subscription اشتراك اشترك subscribe مجاني free خلص", "coupon كوبون خصم discount", "rejected مرفوض غلط error مش",
  "length طول اطوال", "stock خام مخزون remnant فضلات", "start ابدا البدايه work يشتغل",
];
const STOP = new Set("how do i a an the to of in is my what are where can does it on for and or from ازاي ايه في من علي هو هي انا عايز عاوز عاوزه عايزه لو ممكن طب كيف".split(" "));

export const normalise = (text: string) =>
  text.toLowerCase().replace(/[\u064B-\u065F\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");

const GROUP = new Map(SAME.flatMap((line) => { const words = line.split(" "); return words.map((w) => [normalise(w), words[0]] as const); }));

function terms(text: string): Set<string> {
  const words = normalise(text).split(/[^a-z0-9\u0621-\u064A]+/).filter((w) => w.length > 1 && !STOP.has(w));
  return new Set(words.map((w) => {
    // Arabic joins "the", "and", "with" to the word
    const bare = w.replace(/^(وال|بال|لل|ال)/, "");
    return GROUP.get(w) ?? GROUP.get(bare) ?? GROUP.get(bare.replace(/^[وبل]/, "")) ?? bare;
  }));
}

const ENTRIES = TOPICS.flatMap((t) => t.questions.map(([question, answer]) => ({ category: t.category, question, answer, head: terms(`${question} ${t.category}`), body: terms(answer) })));
// a word found in few answers says more than one found everywhere
const weight = (word: string) => Math.log(1 + ENTRIES.length / (1 + ENTRIES.filter((e) => e.head.has(word) || e.body.has(word)).length));

/** Best answers first. `sure` = enough of the question was matched to answer straight away. */
export function search(text: string) {
  const asked = [...terms(text)];
  const total = asked.reduce((sum, w) => sum + weight(w), 0);
  return ENTRIES.map((e) => {
    const score = asked.reduce((sum, w) => sum + weight(w) * (e.head.has(w) ? 3 : e.body.has(w) ? 1 : 0), 0);
    return { category: e.category, question: e.question, answer: e.answer, score, sure: score >= total * 1.6 };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
}
