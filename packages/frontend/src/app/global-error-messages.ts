import type { Locale } from "@/i18n/config";

/**
 * Textos do `global-error.tsx`. Ele substitui o layout raiz quando este quebra, então não existe o provider do
 * next-intl nem como carregar o `messages/<idioma>.json` inteiro sem arriscar falhar de novo. Os três textos ficam
 * aqui e um teste confere que são idênticos a `States.errorTitle`, `States.errorDescription` e `States.retry`.
 */
export interface GlobalErrorMessages {
  title: string;
  description: string;
  retry: string;
}

export const globalErrorMessages: Record<Locale, GlobalErrorMessages> = {
  pt: {
    title: "Algo deu errado",
    description: "Não foi possível carregar esta página. Tente novamente.",
    retry: "Tentar novamente",
  },
  en: {
    title: "Something went wrong",
    description: "We couldn't load this page. Try again.",
    retry: "Try again",
  },
  es: {
    title: "Algo salió mal",
    description: "No pudimos cargar esta página. Inténtalo de nuevo.",
    retry: "Intentar de nuevo",
  },
  zh: {
    title: "出了点问题",
    description: "无法加载此页面。请重试。",
    retry: "重试",
  },
  ja: {
    title: "問題が発生しました",
    description: "このページを読み込めませんでした。もう一度お試しください。",
    retry: "もう一度試す",
  },
  ko: {
    title: "문제가 발생했습니다",
    description: "이 페이지를 불러오지 못했습니다. 다시 시도해 주세요.",
    retry: "다시 시도",
  },
  ar: {
    title: "حدث خطأ ما",
    description: "تعذّر تحميل هذه الصفحة. حاول مرة أخرى.",
    retry: "إعادة المحاولة",
  },
};
