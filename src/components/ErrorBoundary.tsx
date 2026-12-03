import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function getLang(): "ru" | "en" {
  try {
    return localStorage.getItem("openmanga_ui_lang") === "en" ? "en" : "ru";
  } catch {
    return "ru";
  }
}

function extractReadableMessage(error: Error, lang: "ru" | "en"): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string | null };
    if (parsed && typeof parsed.error === "string") {
      if (parsed.error.toLowerCase().includes("missing or insufficient permissions")) {
        return lang === "ru"
          ? "Доступ к данным профиля ограничен правилами безопасности. Проверьте подтверждение e-mail или перезагрузите страницу."
          : "Access to profile data was restricted by security rules. Please verify your email or reload the studio.";
      }
      return parsed.error;
    }
  } catch {
    // Standard runtime error message
  }
  return error.message || (lang === "ru" ? "Непредвиденная ошибка интерфейса." : "Unexpected interface error.");
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const lang = getLang();
    return {
      hasError: true,
      message: extractReadableMessage(error, lang),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Studio ErrorBoundary caught error:", error.message, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = getLang();
    return (
      <div className="min-h-screen bg-[#04070A] text-[#E6F8FF] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#0B2A3D] bg-[#080F16] p-6 space-y-4">
          <h1 className="text-base font-bold text-[#E6F8FF]">
            {lang === "ru" ? "Forge Studio — сбой экрана" : "Forge Studio — Screen Error"}
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-semibold transition-colors"
          >
            {lang === "ru" ? "Перезагрузить студию" : "Reload Studio"}
          </button>
        </div>
      </div>
    );
  }
}
