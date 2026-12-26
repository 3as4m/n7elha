import { useTranslation } from "react-i18next";
import { SiteNav } from "@/components/site/SiteNav";
import { PageShapes } from "@/components/site/PageShapes";
import { PaperSheet } from "@/components/site/PaperSheet";
import { Buddy } from "@/components/site/Buddy";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Seo } from "@/components/Seo";
import { LIME, TEAL } from "@/components/teacher/DashboardAccents";

const EMAIL = "hello@nefelha.com";

export type LegalSection = { title: string; body: string[] };
type LegalPageProps = { kicker: string; title: string; intro: string; updated: string; sections: LegalSection[] };

/* The shell of the two legal pages (Privacy here, and Terms): the title on a
   sheet of cut paper, then plain headings and paragraphs in one reading column.
   Direction comes from <html dir>, set by the language; only the email address
   is forced left to right. */
export const LegalPage = ({ kicker, title, intro, updated, sections }: LegalPageProps) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const display = { fontFamily: "'ArslanWessam', 'Almarai', sans-serif" };

  const withEmail = (text: string) =>
    text.split(EMAIL).flatMap((part, i) => i === 0 ? [part] : [
      <a key={i} dir="ltr" href={`mailto:${EMAIL}`} className="font-semibold underline underline-offset-4">{EMAIL}</a>,
      part,
    ]);

  return (
    <div
      className="relative isolate overflow-x-clip min-h-screen w-full"
      style={{ background: "#F3E7C9", fontFamily: "'Outfit', 'Almarai', system-ui, sans-serif" }}
    >
      <PageShapes />
      <SiteNav />

      <header className="px-5 sm:px-8 pt-10 sm:pt-16">
        <div className="relative mx-auto max-w-2xl">
          <PaperSheet color="#2B3F45" tilt={-1} className="text-white">
            <div className="px-7 sm:px-10 py-10 sm:py-12">
              <span className={`text-[12px] font-semibold ${isAr ? "tracking-normal" : "tracking-[0.25em]"}`} style={{ color: LIME }}>{kicker}</span>
              <h1 className="mt-3 text-[32px] sm:text-[44px] leading-[1.15] tracking-tight" style={display}>{title}</h1>
              <p className="mt-4 text-[16px] leading-relaxed text-white/85">{intro}</p>
              <p className="mt-5 text-[13px] text-white/60">{updated}</p>
            </div>
          </PaperSheet>
          <Buddy shape="sprout" color={TEAL} mood="happy" faceColor="#F3E7C9" className="absolute -top-6 end-4 z-10 w-14 sm:w-16 rotate-6" />
        </div>
      </header>

      <main className="px-6 sm:px-8 pt-12 sm:pt-16 pb-16 sm:pb-24">
        <div className="mx-auto max-w-[38rem]">
          {sections.map(s => (
            <section key={s.title} className="mt-10 first:mt-0">
              <h2 className="text-[24px] sm:text-[28px] leading-snug tracking-tight" style={{ ...display, color: "#2B3F45" }}>{s.title}</h2>
              {s.body.map(p => (
                <p key={p} className="mt-3 text-[16px] sm:text-[17px] leading-[1.9] text-black/75">{withEmail(p)}</p>
              ))}
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
};

const Privacy = () => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const t: LegalPageProps = isAr
    ? {
        kicker: "الخصوصية",
        title: "سياسة الخصوصية",
        intro: "توضح هذه الصفحة ما تحفظه نحلها من بيانات، ولماذا، ومن يطّلع عليها.",
        updated: "آخر تحديث: 26 ديسمبر 2026",
        sections: [
          {
            title: "بيانات المعلم",
            body: [
              "للمعلم حساب يحتوي على بريده الإلكتروني واسمه المعروض وكلمة المرور. يتولى مزوّد خدمة تسجيل الدخول أمر كلمة المرور، ولا نطّلع عليها.",
              "نحفظ الاختبارات التي ينشئها المعلم، والملفات التي يرفعها لتوليد اختبار، وسجلات الألعاب التي يستضيفها.",
            ],
          },
          {
            title: "بيانات الطالب",
            body: [
              "ليس للطالب حساب، ولا نطلب منه بريدًا إلكترونيًا ولا رقم جوال ولا رقم هوية.",
              "يكتب الطالب اسمًا ويختار صورة رمزية، وفي بعض الألعاب يختار كلمة سر خاصة باللعبة من قائمة جاهزة. نحفظ هذا الاسم وإجاباته ونتيجته في تلك اللعبة.",
              "يكفي اسم مستعار. وننصح المدارس بأن يستخدم الطلاب الاسم الأول أو اسمًا مستعارًا فقط.",
            ],
          },
          {
            title: "من يرى النتائج",
            body: [
              "يرى المعلم الذي استضاف اللعبة نتائج الطلاب.",
              "ويرى الزملاء المشاركون في اللعبة نفسها الأسماء والنقاط في لوحة الترتيب.",
            ],
          },
          {
            title: "الكاميرا",
            body: ["في الألعاب الفعلية تُستخدم الكاميرا لقراءة رمز QR على الجهاز فقط. لا تُحفظ أي صور."],
          },
          {
            title: "الذكاء الاصطناعي",
            body: [
              "عندما يطلب المعلم توليد اختبار أو صورة لسؤال، تُرسل الملفات والنصوص التي قدّمها إلى مزوّدي الذكاء الاصطناعي، عبر OpenRouter وGoogle، لإعداد المطلوب.",
              "لا نرسل إليهم أسماء الطلاب ولا إجاباتهم.",
            ],
          },
          {
            title: "مزوّدو الخدمة",
            body: [
              "نستعين بالجهات التالية لتشغيل المنصة: Supabase لقاعدة البيانات وتسجيل الدخول، وVercel لاستضافة الموقع، وOpenRouter وGoogle لتوليد المحتوى بالذكاء الاصطناعي. وتُحمَّل خطوط الموقع من Google Fonts.",
            ],
          },
          {
            title: "الإعلانات والتتبّع",
            body: [
              "لا نعرض إعلانات، ولا نبيع البيانات، ولا نستخدم أدوات تتبّع إعلانية.",
              "نستخدم التخزين في المتصفح لتسجيل الدخول، وحفظ اللغة، وحفظ مفتاح صغير للطالب حتى يعود إلى اللعبة نفسها إذا أعاد تحميل الصفحة.",
            ],
          },
          {
            title: "مدة الحفظ وحقوقك",
            body: [
              "نحتفظ بالبيانات إلى أن يطلب المعلم حذفها.",
              `يستطيع المعلم أو المدرسة أو ولي الأمر طلب الاطلاع على البيانات أو تصحيحها أو حذفها بمراسلتنا على ${EMAIL}`,
              "إذا كان الطلب يخص طالبًا، فاذكر اسم المعلم واللعبة، إذ لا توجد لدينا وسيلة أخرى للتعرّف على الطالب.",
            ],
          },
        ],
      }
    : {
        kicker: "PRIVACY",
        title: "Privacy Policy",
        intro: "This page says what nehelha stores, why, and who sees it.",
        updated: "Last updated: 26 December 2026",
        sections: [
          {
            title: "Teacher data",
            body: [
              "Teachers have an account with an email address, a display name and a password. Our sign-in provider handles the password. We never see it.",
              "We store the quizzes a teacher makes, the files they upload to generate a quiz, and records of the games they host.",
            ],
          },
          {
            title: "Student data",
            body: [
              "Students have no account. We do not ask them for an email address, a phone number or an ID.",
              "A student types a name and picks an avatar. In some games they also pick an in-game password from a ready list. We store that name, their answers and their score for that game.",
              "A nickname is fine. We advise schools to have students use first names or nicknames only.",
            ],
          },
          {
            title: "Who sees results",
            body: [
              "The teacher who hosted the game sees student results.",
              "Classmates in the same game see names and scores on the leaderboard.",
            ],
          },
          {
            title: "Camera",
            body: ["In Physical Games, the camera is used only to read the QR code on the device. No pictures are saved."],
          },
          {
            title: "Artificial intelligence",
            body: [
              "When a teacher asks for an AI-generated quiz or question image, the files and prompts they submit go to AI providers, through OpenRouter and Google, to make it.",
              "We do not send them student names or answers.",
            ],
          },
          {
            title: "Service providers",
            body: [
              "We use these services to run the platform: Supabase for the database and sign-in, Vercel for website hosting, and OpenRouter and Google for AI generation. The site's fonts load from Google Fonts.",
            ],
          },
          {
            title: "Ads and tracking",
            body: [
              "We show no ads, we do not sell data, and we use no advertising trackers.",
              "We use browser storage for sign-in, for your language, and for a small student key, so that reloading the page returns a student to the same game.",
            ],
          },
          {
            title: "Retention and your requests",
            body: [
              "We keep data until the teacher asks us to delete it.",
              `A teacher, school or parent can ask to see, correct or delete data by emailing ${EMAIL}`,
              "If the request is about a student, name the teacher and the game. We have no other way to identify a student.",
            ],
          },
        ],
      };

  return (
    <>
      <Seo
        path="/privacy"
        titleAr="سياسة الخصوصية"
        titleEn="Privacy Policy"
        descriptionAr="ما تحفظه نحلها من بيانات المعلمين والطلاب، ومن يطّلع عليها، وكيف تطلب حذفها."
        descriptionEn="What nehelha stores about teachers and students, who sees it, and how to ask for deletion."
      />
      <LegalPage {...t} />
    </>
  );
};

export default Privacy;
