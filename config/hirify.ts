import type { IHirifyConfig } from "../src/hirify/types.ts";

/**
 * Hirify auto-apply settings. Filter values must match `npm run hirify:guide`.
 * Keep dryRun: true until the scores look right.
 */
export const hirifyConfig: IHirifyConfig = {
  enabled: true,
  dryRun: false,
  topicTitle: "hirify",
  schedule: { times: ["07:00", "14:00", "18:00"], timeZone: "Europe/Moscow" },

  searches: [
    {
      name: "React / Fullstack",
      filters: {
        specializations: ["frontend_dev", "fullstack_dev"],
        skills: ["react", "react native"],
        excluded_skills: ["vue", "angular"],
        excluded_main_stack: ["php", "1c"],
        excluded_grade: ["trainee", "junior"],
        my_location: ["russia"],
        worldwide_remote: true,
        any_relocation: true,
        show_no_salary: true,
        period: "week",
      },
    },
    {
      name: "AI Engineer",
      filters: {
        specializations: ["ai_engineering"],
        skills: ["llm", "rag"],
        excluded_specializations: ["data_science", "machine_learning"],
        excluded_grade: ["trainee", "junior"],
        my_location: ["russia"],
        worldwide_remote: true,
        any_relocation: true,
        show_no_salary: true,
        period: "week",
      },
    },
  ],

  profiles: [
    {
      id: "ai_engineer",
      hirifyProfileId: 2,
      description:
        "AI Engineer / Senior Fullstack, 7+ лет коммерческой разработки. " +
        "AI Engineer в ООО «ПРАНА» (Газпром): интеграция OpenAI, Anthropic и YandexGPT через API; " +
        "промпты, tool calling, AI-агенты и LLM-пайплайны на LangChain и LangGraph; " +
        "RAG с pgvector и Qdrant; оценка качества ответов и снижение галлюцинаций; " +
        "оптимизация стоимости и кэширование запросов; backend на Python/FastAPI и Node.js/TypeScript, " +
        "интерфейсы на React/Next.js; локальные модели Ollama и vLLM, OCR и speech-to-text. " +
        "Также: LangFuse, Ragas, DeepEval, Qdrant, векторный поиск. " +
        "Английский рабочий. Подходят роли AI Engineer, LLM Engineer, разработчик AI-агентов и RAG, " +
        "fullstack с сильной AI-частью. Не подходят роли, где нужен ML research, обучение моделей с нуля " +
        "или Data Science без продуктовой разработки.",
      dealBreakers: [
        "Роль не связана с разработкой AI-продуктов, LLM, агентов или RAG",
        "Требуется ML research или обучение моделей с нуля как основная работа",
        "Основной язык или платформа вакансии не из опыта кандидата: Kotlin, .NET, WordPress, Java",
      ],
      resumePath: "assets/apply/Roman_Pramzin_AI-Engineer_ru.pdf",
      coverLetterPath: "assets/apply/cover_letter_ai_ru.txt",
    },
    {
      id: "fullstack",
      hirifyProfileId: 1,
      description:
        "Senior Frontend / Fullstack Engineer, 7+ лет. Основной стек: React, React Native, Next.js, " +
        "TypeScript, JavaScript, Node.js (Express, Fastify, Hono), PostgreSQL, MongoDB. " +
        "Запускал мобильные и веб-продукты полного цикла, App Store и Google Play. " +
        "Python, Java или Go на бэкенде допустимы, если основная роль фронт или React. " +
        "Английский рабочий. Remote, гибрид, офис и релокация допустимы.",
      dealBreakers: [
        "Основной стек не React, TypeScript, JavaScript или Node.js",
        "Нативная мобильная разработка Swift или Kotlin без React Native как основная работа",
        "Основной язык вакансии Kotlin, Swift, Java, C#, PHP, Go или Python, а React только дополнение",
      ],
      resumePath: "assets/apply/Roman_Pramzin_Fullstack_Dev_ru.pdf",
      coverLetterPath: "assets/apply/cover_letter_ru.txt",
    },
  ],

  defaultProfile: "fullstack",
  profileTieMargin: 5,

  scoring: {
    minApplyScore: 75,
    weights: { stack: 35, role: 25, terms: 20, grade: 10, domain: 10 },
    dealBreakers: [
      "Просят оплату, взнос или платное обучение",
      "Вакансия требует переезда в страну, куда кандидат не готов",
      "Вакансия уровня junior",
    ],
  },

  limits: {
    maxReadsPerRun: 150,
    maxRevealsPerRun: 20,
    maxAppliesPerRun: 15,
  },
};
