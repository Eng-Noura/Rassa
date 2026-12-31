// What the chat itself says, in both languages.
export type Lang = "en" | "ar";

export const TEXT = {
  en: {
    hello: "Hi! I’m Arasso, your Rassa assistant. Choose a topic.", typing: "Typing…", showMe: "Show me", thanks: "Thanks!",
    topics: "← Topics", myProject: "My project", noProject: "Open a project first.", failed: "I could not read the project. Please try again.", close: "Close", tour: "Take the tour", send: "Send", skip: "Skip", next: "Next", done: "Done",
    placeholder: "Type your question… اكتب سؤالك",
    note: "Typed questions may be sent to Google’s AI and reviewed to improve answers. Don’t enter confidential details.",
    openList: "Open the Part List", check: "Before nesting, check your plates:", noMaterial: "without a material", noThickness: "without a thickness",
    unsure: "I am not sure. Did you mean one of these? Choose it below.", unknown: "I don’t know that one yet. Choose a topic below.",
  },
  ar: {
    hello: "أهلاً! أنا أرصّو، مساعدك في Rassa. اختار موضوع.", typing: "بيكتب…", showMe: "ورّيني", thanks: "شكراً!",
    topics: "→ المواضيع", myProject: "مشروعي", noProject: "افتح مشروع الأول.", failed: "ماقدرتش أقرا المشروع. جرب تاني.", close: "إغلاق", tour: "جولة سريعة", send: "إرسال", skip: "تخطي", next: "التالي", done: "تم",
    placeholder: "اكتب سؤالك… Type your question",
    note: "الأسئلة المكتوبة ممكن تتبعت لـ AI بتاع Google وتتراجع لتحسين الردود. ماتكتبش بيانات سرية.",
    openList: "افتح الـ Part List", check: "قبل الرص، راجع الألواح:", noMaterial: "من غير خامة", noThickness: "من غير تخانة",
    unsure: "مش متأكد. تقصد واحد من دول؟ اختاره من تحت.", unknown: "لسه مش عارف الإجابة دي. اختار موضوع من تحت.",
  },
} as const;
