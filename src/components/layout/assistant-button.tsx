"use client";
// The robot in the corner: a list of common questions with written answers. No AI and no network calls.
import * as React from "react";
import { X } from "lucide-react";
import { Mascot } from "@/components/ui/mascot";

const FAQ: [question: string, answer: string][] = [
  ["أضيف قطعة إزاي؟", "من صفحة Takeoff دوس Add Part، اختار الشكل من Shape Library، اكتب المقاسات، وبعدين Add to Part List."],
  ["أضيف ماسورة إزاي؟", "في Add Part اختار Pipes، وبعدها المقاس، وبعدها التخانة. اكتب الطول بالمللي وضيف القطعة."],
  ["أضيف Branch إزاي؟", "اختار Branches، وبعدها T-Branch أو Angled أو Offset. اكتب أقطار وتخانات الماسورة والفرع وطول الفرع."],
  ["ليه الـ Branch مرفوض؟", "شوف الرسالة اللي جنب الروبوت. غالبًا: الفرع أكبر من الماسورة، أو الـ Offset مخليه خارج جنبها، أو الزاوية بره 15° لـ 90°، أو الفتحة خارجة عن طول الماسورة."],
  ["طول الفرع بيتقاس منين؟", "أقصر طول ظاهر من السطح الخارجي للماسورة الرئيسية لحد طرف الفرع."],
  ["أعدّل Branch إزاي؟", "افتح اللوح من الـ Part List. الفرع والرئيسية سطرين منفصلين، فلو المقاسات اتغيرت عدّل الاتنين."],
  ["أستورد قطع من Excel إزاي؟", "في صفحة Takeoff دوس Import واختار ملف Excel أو CSV."],
];

export function AssistantButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 print:hidden" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {open && (
        <section dir="rtl" lang="ar" aria-label="المساعد" className="max-h-[60vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border bg-card p-3 text-sm text-foreground shadow-xl">
          <div className="mb-2 flex items-center gap-2">
            <Mascot mood="wave" />
            <p className="flex-1 font-semibold">أهلًا، تحب تسأل عن إيه؟</p>
            <button type="button" aria-label="إغلاق" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
          </div>
          {FAQ.map(([q, a]) => (
            <details key={q} name="faq" className="border-t border-border py-2">
              <summary className="cursor-pointer font-medium">{q}</summary>
              <p className="mt-1 text-muted-foreground">{a}</p>
            </details>
          ))}
        </section>
      )}
      <button type="button" aria-label="المساعد" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="rounded-full border border-border bg-card p-1 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Mascot mood="support" className="h-14 w-14" />
      </button>
    </div>
  );
}
