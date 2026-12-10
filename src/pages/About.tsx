import { useTranslation } from "react-i18next";
import saudiMap from "@/assets/saudi-map-light.svg";
import { LIME, SAND, TEAL } from "@/components/teacher/DashboardAccents";
import { SiteNav } from "@/components/site/SiteNav";
import { PageShapes } from "@/components/site/PageShapes";
import { PaperSheet } from "@/components/site/PaperSheet";
import { Buddy } from "@/components/site/Buddy";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Seo } from "@/components/Seo";

const About = () => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const t = isAr
    ? {
        kicker: "من نحن",
        title: "كنا الطلاب اللي في آخر الصف",
        sub: "نحلها شركة ناشئة سعودية في تقنية التعليم (EdTech)، تستخدم التلعيب (Gamification) لتحوّل الدرس إلى لعبة يلعبها الفصل كله: نقاط وتحديات ومنافسة على أسئلة المنهج نفسها. والنتيجة دافع داخلي حقيقي عند الطالب، يخليه ينتظر الحصة بدل ما يتهرّب منها، ويغيّر علاقته بالمدرسة كلها.",
        sub2: "جلسنا سنين في آخر الصف نعدّ الدقايق، ونعرف بالضبط وش يطفّي الطالب ووش يشعله. اليوم نبني الشي اللي تمنينا يكون موجود وقتها: حصة يدخلها الطالب متحمس، ويطلع منها فاهم.",
        motto: ["نلعب", "نتعلّم", "نتغيّر"],



        missionTitle: "طموحنا يبدأ من الخليج",
        mapCaption: "من هنا نبدأ",
        m2: "نبني نحلها لتعمل في الفصل الواقعي كما هو: الفصل الذي لا يملك جهازًا لكل طالب، والفصل الذي يملك. لهذا السبب تحديدًا بنينا نمط الألعاب الفعلية بلوح مطبوع ورموز QR، حتى لا تكون التقنية شرطًا لدخول التجربة.",

        valuesKicker: "أهدافنا",
        valuesTitle: "ليش أسسنا نحلها",
        values: [
          "أن يصبح التعلّم التفاعلي هو الأصل في فصول الخليج، لا الاستثناء الذي يحدث مرة في الفصل الدراسي",
          "تغيير جودة التعليم وتحسينها في المملكة والوطن العربي",
          "تحسين العلاقة بين الطالب والمعلم في المدرسة، بزرع الشغف للتعلّم",
          "دمج التقنية في التعليم",
        ],

      }
    : {
        kicker: "ABOUT US",
        title: "We were the kids in the back row",
        sub: "nehelha is a Saudi EdTech startup that uses gamification to turn the lesson into a game the whole class plays: points, challenges and real competition on the curriculum's own questions. The result is real intrinsic motivation: students look forward to class instead of dodging it, and their whole relationship with school changes.",
        sub2: "We spent years in the back row counting the minutes, and we know exactly what switches a student off and what lights them up. Today we are building what we wished existed back then: a lesson students walk into excited and leave understanding.",
        motto: ["We play", "We learn", "We change"],



        missionTitle: "Our ambition starts with the Gulf",
        mapCaption: "This is where we start",
        m2: "We build nehelha for the classroom as it actually is: the one without a device for every student, and the one with. That is exactly why we built Physical Games, a printed board and QR codes, so that technology is never the price of admission.",

        valuesKicker: "OUR GOALS",
        valuesTitle: "Why we started nehelha",
        values: [
          "Make interactive learning the norm in Gulf classrooms, not the exception that happens once a semester",
          "Change and raise the quality of education in the Kingdom and the Arab world",
          "Improve the relationship between student and teacher by planting a passion for learning",
          "Bring technology into education",
        ],

      };

  return (
    <div
      className="relative isolate overflow-x-clip min-h-screen w-full"
      style={{ background: "#F3E7C9", fontFamily: "'Outfit', 'Almarai', system-ui, sans-serif" }}
    >
      <Seo
        path="/about"
        titleAr="من نحن — نحلها، شركة تقنية تعليم سعودية"
        titleEn="About Us — nehelha, an EdTech Startup in Saudi Arabia"
        descriptionAr="نحلها شركة ناشئة سعودية في تقنية التعليم أسسها طلاب سابقون أرادوا منصة تعليمية تفاعلية مصممة للفصل العربي من الأساس، لا مترجمة عنه. تعرّف على قصتنا وقيمنا."
        descriptionEn="nehelha is a Saudi EdTech startup founded by former students who wanted an interactive learning platform built for the Arabic classroom from the ground up, not translated into it. Meet our story and values."
      />
      <PageShapes />
      <SiteNav />

      {/* ---------------- HERO ---------------- */}
      <section className="wrap px-5 sm:px-8 md:px-14 pt-10 sm:pt-16 pb-14 sm:pb-20">
        <span className={`text-[12px] font-semibold text-[#2B3F45] ${isAr ? "tracking-normal" : "tracking-[0.25em]"}`}>{t.kicker}</span>
        <h1
          className="mt-3 max-w-2xl leading-[1.1] tracking-tight text-[32px] sm:text-[46px]"
          style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif", color: "#2B3F45" }}
        >
          {t.title}
        </h1>
        <p className="mt-5 max-w-xl text-[16px] sm:text-[17px] leading-relaxed text-black/70">{t.sub}</p>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-black/60">{t.sub2}</p>
        <p className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[22px] sm:text-[28px]" style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif", color: "#2B3F45" }}>
          {t.motto.map((w, i) => (
            <span key={w} className="inline-flex items-center gap-4">
              {i > 0 && <span className="h-2.5 w-2.5 rounded-full" style={{ background: i === 1 ? LIME : TEAL }} />}
              <span style={i === 2 ? { color: TEAL } : undefined}>{w}</span>
            </span>
          ))}
        </p>
      </section>

      {/* ---------------- MISSION ---------------- */}
      {/* A slate sheet of cut paper laid on the page (the home page's story
          sheet), the map, and the faint wordmark behind. */}
      <section className="relative z-10 mt-6 px-4 sm:px-8 md:px-12 py-8 sm:py-12">
        <PaperSheet color={NAVY} tilt={-1} className="wrap text-white">
          <div className="relative isolate overflow-hidden px-7 sm:px-12 md:px-16 py-12 sm:py-16">
            <span
              aria-hidden
              className="pointer-events-none select-none absolute -z-10 -top-4 end-[-2%] text-[150px] sm:text-[230px] leading-none text-white opacity-[0.07]"
              style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}
            >
              نحلها
            </span>

            <div className="relative grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] gap-12 lg:gap-16 items-center">
              <div className="max-w-2xl">
                <h2 className="text-[32px] sm:text-[44px] tracking-tight leading-[1.1]" style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>
                  {t.missionTitle}
                </h2>
                <div className="mt-6 h-1 w-16 rounded-full" style={{ background: LIME }} />
                <p className="mt-6 text-[17px] sm:text-[19px] leading-relaxed text-white font-medium">{t.m2}</p>
              </div>

              <div className="relative mx-auto w-full max-w-sm">
                <img src={saudiMap} alt={isAr ? "المملكة العربية السعودية" : "Saudi Arabia"} className="w-full" />
                <p className="mt-5 text-center text-[13px] font-semibold text-white/80">{t.mapCaption}</p>
              </div>
            </div>
          </div>
        </PaperSheet>
        <div aria-hidden dir="ltr" className="absolute bottom-2 sm:bottom-4 left-8 sm:left-16 z-20 flex items-end gap-1 sm:gap-2">
          <Buddy shape="splash" color={LIME} mood="grin" className="w-12 sm:w-16 -rotate-6" />
          <Buddy shape="heart" color="#E8794A" mood="happy" className="w-10 sm:w-14 rotate-6" />
        </div>
      </section>

      {/* ---------------- VALUES ---------------- */}
      {/* The four goals the company was founded on, one line each: a large
          outlined number and the goal in display type. Rows split by hairlines,
          no icon tiles, nothing sticky. */}
      <section className="wrap px-5 sm:px-8 md:px-14 py-16 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] gap-10 lg:gap-16">
          <div>
            <span className={`text-[13px] font-bold ${isAr ? "tracking-normal" : "tracking-[0.25em]"}`} style={{ color: TEAL }}>{t.valuesKicker}</span>
            <h2 className="mt-3 text-[30px] sm:text-[42px] tracking-tight leading-[1.1]" style={{ color: "#2B3F45", fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>
              {t.valuesTitle}
            </h2>
          </div>

          <ol>
            {t.values.map((v, i) => (
              <li key={v} className="grid items-center grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6.5rem_minmax(0,1fr)] gap-4 sm:gap-6 py-8 sm:py-10 border-t border-black/15 last:border-b">
                <span
                  className="text-[64px] sm:text-[88px] leading-[0.8] font-extrabold"
                  style={{ color: "transparent", WebkitTextStroke: `2px ${i % 2 ? LIME : TEAL}`, fontFamily: "'Outfit', 'Almarai', sans-serif" }}
                >
                  {isAr ? ["١", "٢", "٣", "٤"][i] : i + 1}
                </span>
                <div>
                  <h3 className="text-[24px] sm:text-[32px] tracking-tight leading-[1.35]" style={{ color: "#2B3F45", fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>{v}</h3>
                </div>
              </li>
            ))}
          </ol>
        </div>

      </section>

      <SiteFooter />
    </div>
  );
};

const NAVY = "#2B3F45";  // the mission sheet, the dark slate of the footer and the nav buttons

export default About;
