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
        sub: "نفلها شركة ناشئة سعودية في تقنية التعليم (EdTech)، تستخدم التلعيب (Gamification) لتحوّل الدرس إلى لعبة يلعبها الفصل كله: نقاط وتحديات ومنافسة على أسئلة المنهج نفسها. والنتيجة دافع داخلي حقيقي عند الطالب، يخليه ينتظر الحصة بدل ما يتهرّب منها، ويغيّر علاقته بالمدرسة كلها.",
        sub2: "جلسنا سنين في آخر الصف نعدّ الدقايق، ونعرف بالضبط وش يطفّي الطالب ووش يشعله. اليوم نبني الشي اللي تمنينا يكون موجود وقتها: حصة يدخلها الطالب متحمس، ويطلع منها فاهم.",
        motto: ["نلعب", "نتعلّم", "نتغيّر"],



        missionTitle: "طموحنا يبدأ من الخليج",
        m1: "هدفنا أن يصبح التعلّم التفاعلي هو الأصل في فصول الخليج، لا الاستثناء الذي يحدث مرة في الفصل الدراسي.",
        mapCaption: "من هنا نبدأ",
        m2: "نبني نفلها لتعمل في الفصل الواقعي كما هو: الفصل الذي لا يملك جهازًا لكل طالب، والفصل الذي يملك. لهذا السبب تحديدًا بنينا نمط الألعاب الفعلية بلوح مطبوع ورموز QR، حتى لا تكون التقنية شرطًا لدخول التجربة.",

        valuesKicker: "ما الذي يوجّهنا",
        valuesTitle: "ثلاثة مبادئ لا نتنازل عنها",
        v1t: "الطالب لازم يبي يكون هنا", v1d: "إذا الطالب ما يبي يحضر الحصة، ولا شي ثاني يشتغل. لا منهج ولا تقرير ولا اختبار. نبدأ من الحماس، والباقي يجي وراه.",
        v2t: "اللعب جدّ", v2d: "المتعة هي الطريق، والتعلّم هو الهدف. كل فوز في اللعبة وراه إجابة صحيحة، وما نضيف شي يلهي الطالب عن السؤال.",
        v3t: "المعلم قلب الحصة", v3d: "ما نبي نستبدل المعلم. نعطيه أدوات تخلي حصته هي اللي يستناها الطلاب، وهو اللي يقودها.",

      }
    : {
        kicker: "ABOUT US",
        title: "We were the kids in the back row",
        sub: "nefelha is a Saudi EdTech startup that uses gamification to turn the lesson into a game the whole class plays: points, challenges and real competition on the curriculum's own questions. The result is real intrinsic motivation: students look forward to class instead of dodging it, and their whole relationship with school changes.",
        sub2: "We spent years in the back row counting the minutes, and we know exactly what switches a student off and what lights them up. Today we are building what we wished existed back then: a lesson students walk into excited and leave understanding.",
        motto: ["We play", "We learn", "We change"],



        missionTitle: "Our ambition starts with the Gulf",
        m1: "We want interactive learning to become the default in GCC classrooms, not the exception that happens once a semester.",
        mapCaption: "This is where we start",
        m2: "We build nefelha for the classroom as it actually is: the one without a device for every student, and the one with. That is exactly why we built Physical Games, a printed board and QR codes, so that technology is never the price of admission.",

        valuesKicker: "WHAT GUIDES US",
        valuesTitle: "Three principles we don't compromise on",
        v1t: "Students have to want to be there", v1d: "If students don't want to be in class, nothing else works: not the curriculum, not the report, not the test. We start from excitement, and the rest follows.",
        v2t: "Play is serious", v2d: "Fun is the way, learning is the goal. Every win in the game comes from a right answer, and we add nothing that pulls students away from the question.",
        v3t: "The teacher is the heart of the lesson", v3d: "We are not here to replace teachers. We give them tools that make their lesson the one students wait for, with them leading it.",

      };

  const values = [
    { title: t.v1t, desc: t.v1d },
    { title: t.v2t, desc: t.v2d },
    { title: t.v3t, desc: t.v3d },
  ];


  return (
    <div
      className="relative isolate overflow-x-clip min-h-screen w-full"
      style={{ background: "#F3E7C9", fontFamily: "'Outfit', 'Almarai', system-ui, sans-serif" }}
    >
      <Seo
        path="/about"
        titleAr="من نحن — نفلها، شركة تقنية تعليم سعودية"
        titleEn="About Us — nefelha, an EdTech Startup in Saudi Arabia"
        descriptionAr="نفلها شركة ناشئة سعودية في تقنية التعليم أسسها طلاب سابقون أرادوا منصة تعليمية تفاعلية مصممة للفصل العربي من الأساس، لا مترجمة عنه. تعرّف على قصتنا وقيمنا."
        descriptionEn="nefelha is a Saudi EdTech startup founded by former students who wanted an interactive learning platform built for the Arabic classroom from the ground up, not translated into it. Meet our story and values."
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
              نفلها
            </span>

            <div className="relative grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] gap-12 lg:gap-16 items-center">
              <div className="max-w-2xl">
                <h2 className="text-[32px] sm:text-[44px] tracking-tight leading-[1.1]" style={{ fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>
                  {t.missionTitle}
                </h2>
                <div className="mt-6 h-1 w-16 rounded-full" style={{ background: LIME }} />
                <p className="mt-6 text-[17px] sm:text-[19px] leading-relaxed text-white font-medium">{t.m1}</p>
                <p className="mt-4 text-[15px] leading-relaxed text-white/75">{t.m2}</p>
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
      {/* Three principles as big statements: a large outlined number, the
          principle in display type, one line under it. Rows split by hairlines,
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
            {values.map((v, i) => (
              <li key={v.title} className="grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6.5rem_minmax(0,1fr)] gap-4 sm:gap-6 py-8 sm:py-10 border-t border-black/15 last:border-b">
                <span
                  className="text-[64px] sm:text-[88px] leading-[0.8] font-extrabold"
                  style={{ color: "transparent", WebkitTextStroke: `2px ${i === 1 ? LIME : TEAL}`, fontFamily: "'Outfit', 'Almarai', sans-serif" }}
                >
                  {isAr ? ["١", "٢", "٣"][i] : i + 1}
                </span>
                <div>
                  <h3 className="text-[24px] sm:text-[32px] tracking-tight leading-[1.15]" style={{ color: "#2B3F45", fontFamily: "'ArslanWessam', 'Almarai', sans-serif" }}>{v.title}</h3>
                  <p className="mt-3 max-w-xl text-[15px] sm:text-[16px] leading-relaxed text-black/65">{v.desc}</p>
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
