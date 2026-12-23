import type { Locale } from "@/i18n/config";

/**
 * Textos do `global-error.tsx`. Ele substitui o layout raiz quando este quebra, então não existe o provider do
 * next-intl nem como carregar o `messages/<idioma>.json` inteiro sem arriscar falhar de novo. Os textos ficam
 * aqui e um teste confere que são idênticos aos de `States` no JSON.
 */
export interface GlobalErrorMessages {
  label: string;
  title: string;
  description: string;
  retry: string;
  home: string;
  help: string;
}

export const globalErrorMessages: Record<Locale, GlobalErrorMessages> = {
  pt: {
    label: "Erro 500",
    title: "Algo falhou do nosso lado",
    description: "Não é algo que você fez. Tente de novo em instantes.",
    retry: "Tentar de novo",
    home: "Início",
    help: "Ajuda",
  },
  en: {
    label: "Error 500",
    title: "Something failed on our side",
    description: "It's not something you did. Try again in a moment.",
    retry: "Try again",
    home: "Home",
    help: "Help",
  },
  es: {
    label: "Error 500",
    title: "Algo falló de nuestro lado",
    description: "No es algo que hayas hecho. Inténtalo de nuevo en unos instantes.",
    retry: "Intentar de nuevo",
    home: "Inicio",
    help: "Ayuda",
  },
  zh: {
    label: "错误 500",
    title: "我们这边出了故障",
    description: "这不是你的操作造成的。请稍后重试。",
    retry: "重试",
    home: "首页",
    help: "帮助",
  },
  ja: {
    label: "エラー 500",
    title: "こちら側で問題が発生しました",
    description: "お客様の操作が原因ではありません。しばらくしてからもう一度お試しください。",
    retry: "もう一度試す",
    home: "ホーム",
    help: "ヘルプ",
  },
  ko: {
    label: "오류 500",
    title: "저희 쪽에서 문제가 발생했습니다",
    description: "회원님의 잘못이 아닙니다. 잠시 후 다시 시도해 주세요.",
    retry: "다시 시도",
    home: "홈",
    help: "도움말",
  },
  ar: {
    label: "خطأ 500",
    title: "حدث خلل من جانبنا",
    description: "ليس بسبب شيء فعلته. حاول مرة أخرى بعد لحظات.",
    retry: "إعادة المحاولة",
    home: "الرئيسية",
    help: "المساعدة",
  },
};
