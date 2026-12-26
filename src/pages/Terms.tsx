import { useTranslation } from "react-i18next";
import { Seo } from "@/components/Seo";
import { LegalPage, type LegalSection } from "@/pages/Privacy";

const AR: LegalSection[] = [
  {
    title: "من يستخدم نحلها",
    body: [
      "ينشئ المعلمون والمدارس الحسابات.",
      "يشارك الطلاب في الألعاب تحت إشراف معلمهم.",
    ],
  },
  {
    title: "مسؤولية صاحب الحساب",
    body: [
      "صاحب الحساب مسؤول عن حسابه، وعن المحتوى الذي يضيفه، وعن الألعاب التي يستضيفها، وعن إشرافه على طلابه فيها.",
    ],
  },
  {
    title: "الاستخدام المقبول",
    body: [
      "لا تُستخدم أسماء أو محتويات مسيئة.",
      "لا تحاول تعطيل الخدمة أو الغش فيها.",
      "لا ترفع مواد لا تملك حق استخدامها، ولا سجلات شخصية للطلاب.",
    ],
  },
  {
    title: "ملكية المحتوى",
    body: [
      "يبقى محتوى المعلم ملكًا له.",
      "ويأذن لنا بحفظه وعرضه بالقدر اللازم لتشغيل الخدمة.",
    ],
  },
  {
    title: "الأسئلة المولّدة بالذكاء الاصطناعي",
    body: ["قد تحتوي الأسئلة المولّدة على أخطاء. على المعلم مراجعتها قبل استخدامها."],
  },
  {
    title: "مستويات نافس",
    body: ["مستويات التدريب على نافس تقدير من عندنا، وليست نتائج رسمية من هيئة تقويم التعليم والتدريب."],
  },
  {
    title: "الخدمة والتغييرات",
    body: [
      "نقدّم الخدمة كما هي، وقد تتغير.",
      "يجوز لنا إغلاق أي حساب يخالف هذه الشروط.",
      "إذا غيّرنا الشروط نشرنا التغيير في هذه الصفحة مع تحديث التاريخ.",
    ],
  },
  {
    title: "القانون المطبّق",
    body: ["تخضع هذه الشروط لأنظمة المملكة العربية السعودية."],
  },
  {
    title: "التواصل",
    body: ["لأي سؤال عن هذه الشروط راسلنا على hello@nefelha.com"],
  },
];

const EN: LegalSection[] = [
  {
    title: "Who may use nehelha",
    body: [
      "Teachers and schools create accounts.",
      "Students play under their teacher's supervision.",
    ],
  },
  {
    title: "Account holder responsibilities",
    body: [
      "The account holder is responsible for their account, the content they add, the games they host and the supervision of their students in those games.",
    ],
  },
  {
    title: "Acceptable use",
    body: [
      "Do not use abusive names or content.",
      "Do not try to break the service or cheat it.",
      "Do not upload material you have no right to use, or personal student records.",
    ],
  },
  {
    title: "Your content",
    body: [
      "Teachers keep ownership of their own content.",
      "They let us store and show it as needed to run the service.",
    ],
  },
  {
    title: "AI-generated questions",
    body: ["AI-generated questions can be wrong. The teacher should review them before using them."],
  },
  {
    title: "Nafs levels",
    body: ["The Nafs practice levels are our own estimate. They are not official results from the Education and Training Evaluation Commission (ETEC)."],
  },
  {
    title: "The service and changes",
    body: [
      "The service is provided as is and may change.",
      "We may close accounts that break these terms.",
      "If we change these terms, we will post the change on this page and update the date.",
    ],
  },
  {
    title: "Governing law",
    body: ["The laws of Saudi Arabia apply to these terms."],
  },
  {
    title: "Contact",
    body: ["For any question about these terms, email hello@nefelha.com"],
  },
];

const Terms = () => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  return (
    <>
      <Seo
        path="/terms"
        titleAr="شروط الاستخدام"
        titleEn="Terms of Use"
        descriptionAr="شروط استخدام نحلها للمعلمين والمدارس والطلاب."
        descriptionEn="The terms for teachers, schools and students using nehelha."
      />
      <LegalPage
        kicker={isAr ? "الشروط" : "TERMS"}
        title={isAr ? "شروط الاستخدام" : "Terms of Use"}
        intro={isAr ? "باستخدامك نحلها فإنك توافق على هذه الشروط." : "By using nehelha you agree to these terms."}
        updated={isAr ? "آخر تحديث: 26 ديسمبر 2026" : "Last updated: 26 December 2026"}
        sections={isAr ? AR : EN}
      />
    </>
  );
};

export default Terms;
