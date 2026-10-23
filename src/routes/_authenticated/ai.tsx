import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, Send, ImagePlus, X, Bot, User, Code, BookOpen, Lightbulb, Copy, Plus, History, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askAiAssistant } from "@/lib/ai.functions";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated/ai")({
  head: () => ({
    meta: [
      { title: "المساعد الذكي | منصتك" },
      { name: "description", content: "مساعدك الذكي لشرح الدروس وحل المسائل ومعرفة كورسات وكتب المنصة." },
      { property: "og:title", content: "المساعد الذكي | منصتك" },
      { property: "og:description", content: "اسأل أي شيء في دراستك أو كتب المنصة والـ AI هيساعدك فوراً." },
    ],
  }),
  component: AiChatPage,
});

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  imageUrl?: string;
  time: string;
}

interface ChatSession {
  id: string;
  title: string;
  date: string;
  messages: ChatMessage[];
}

const STORAGE_KEY = "mansitk_ai_chat_sessions_v1";

function AiChatPage() {
  const { profile } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const callAi = useServerFn(askAiAssistant);

  // تحميل المحادثات المحفوظة من المتصفح عند الفتح
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: ChatSession[] = JSON.parse(saved);
        if (parsed.length > 0) {
          setSessions(parsed);
          setActiveSessionId(parsed[0].id);
          setMessages(parsed[0].messages);
          return;
        }
      }
    } catch (e) {
      console.error(e);
    }

    // محادثة ترحيبية جديدة افتراضية
    startNewChat();
  }, []);

  // حفظ المحادثات تلقائياً عند أي تغيير في الرسائل
  useEffect(() => {
    if (!activeSessionId || messages.length === 0) return;
    setSessions((prev) => {
      const updated = prev.map((s) => {
        if (s.id === activeSessionId) {
          const firstUserMsg = messages.find((m) => m.sender === "user");
          const title = firstUserMsg ? firstUserMsg.text.slice(0, 30) : s.title;
          return { ...s, title, messages };
        }
        return s;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  }, [messages, activeSessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const startNewChat = () => {
    const newId = Date.now().toString();
    const welcomeMsg: ChatMessage = {
      id: "welcome-" + newId,
      sender: "ai",
      text: `أهلاً بيك يا ${profile?.name || "بطل"}! أبشر يا حبيبي.. أنا معاك في أي وقت: مسألة صعبة، كورس بتدور عليه، كتاب مش لاقيه، أو كود محتاج تفهمه. اسألني ومن عيوني هظبطهالك! ✨`,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };
    const newSession: ChatSession = {
      id: newId,
      title: "محادثة جديدة",
      date: new Date().toLocaleDateString("ar-EG"),
      messages: [welcomeMsg],
    };

    setSessions((prev) => {
      const all = [newSession, ...prev];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      return all;
    });
    setActiveSessionId(newId);
    setMessages([welcomeMsg]);
    setShowHistory(false);
  };

  const switchSession = (session: ChatSession) => {
    setActiveSessionId(session.id);
    setMessages(session.messages);
    setShowHistory(false);
  };

  const deleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const filtered = sessions.filter((s) => s.id !== id);
    setSessions(filtered);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    if (activeSessionId === id) {
      if (filtered.length > 0) {
        switchSession(filtered[0]);
      } else {
        startNewChat();
      }
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("حجم الصورة كبير، اختار صورة أقل من 5 ميجا");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setSelectedImage(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || input;
    if (!textToSend.trim() && !selectedImage) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: textToSend,
      imageUrl: selectedImage || undefined,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    const imgPayload = selectedImage;
    setSelectedImage(null);
    setLoading(true);

    try {
      // إرسال سياق المحادثة كاملاً للسيرفر ليتذكر الكلام السابق
      const historyPayload = nextMessages
        .filter((m) => m.id !== "welcome")
        .slice(-6)
        .map((m) => ({
          role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));

      const res = await callAi({
        data: {
          message: textToSend,
          imageBase64: imgPayload || undefined,
          mode: isGeneratingImage ? "image" : "chat",
          history: historyPayload,
        },
      });

      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: "ai",
        text: res.reply,
        imageUrl: res.imageUrl,
        time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages([...nextMessages, aiMsg]);
      setIsGeneratingImage(false);
    } catch {
      toast.error("حدث خطأ في الاتصال، حاول مرة أخرى");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto flex h-[calc(100vh-8.5rem)] max-w-2xl flex-col bg-background p-2 sm:p-4">
        {/* شريط التحكم العلوي */}
        <div className="mb-2 flex items-center justify-between rounded-2xl border border-primary/20 bg-card/90 p-3 shadow-sm backdrop-blur">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-tr from-primary to-accent text-primary-foreground shadow-sm">
              <Sparkles className="size-4.5 animate-pulse" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-foreground">ذكاء منصتك ✨</h1>
              <p className="text-[11px] text-muted-foreground">متذكر سياق كلامك وعارف كل كورسات وكتب المنصة</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowHistory(!showHistory)}
              className="h-8 gap-1 rounded-full px-2.5 text-xs"
              title="سجل المحادثات القديمة"
            >
              <History className="size-3.5" />
              السجل ({sessions.length})
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={startNewChat}
              className="h-8 gap-1 rounded-full px-2.5 text-xs"
            >
              <Plus className="size-3.5" />
              شات جديد
            </Button>
          </div>
        </div>

        {/* درج السجل للمحادثات السابقة */}
        {showHistory && (
          <div className="mb-2 max-h-48 overflow-y-auto rounded-xl border border-border bg-card p-2 text-xs shadow-md">
            <p className="mb-2 font-bold text-muted-foreground">📜 سجل محادثاتك السابقة:</p>
            <div className="space-y-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => switchSession(s)}
                  className={`flex cursor-pointer items-center justify-between rounded-lg p-2 transition-colors ${
                    s.id === activeSessionId ? "bg-primary/15 font-bold text-primary" : "hover:bg-muted"
                  }`}
                >
                  <span className="truncate">{s.title || "محادثة"}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground">{s.date}</span>
                    <button
                      onClick={(e) => deleteSession(s.id, e)}
                      className="text-muted-foreground hover:text-destructive"
                      title="حذف المحادثة"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* الأسئلة السريعة للاقتراح */}
        {messages.length <= 2 && (
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              onClick={() => handleSend("إيه الكتب والكورسات المتوفرة على المنصة؟")}
              className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-foreground hover:bg-muted"
            >
              <BookOpen className="size-3 text-primary" />
              محتويات المنصة
            </button>
            <button
              onClick={() => handleSend("اشرح لي أهم نقاط الدرس ده")}
              className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-foreground hover:bg-muted"
            >
              <Lightbulb className="size-3 text-warning" />
              لخص درس
            </button>
            <button
              onClick={() => handleSend("اكتب لي كود بايثون بسيط يشرح الفكرة")}
              className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-foreground hover:bg-muted"
            >
              <Code className="size-3 text-accent" />
              كود برمجي
            </button>
          </div>
        )}

        {/* قائمة الرسائل */}
        <div className="flex-1 space-y-3 overflow-y-auto px-1 py-2">
          {messages.map((m) => {
            const isAi = m.sender === "ai";
            return (
              <div
                key={m.id}
                className={`flex gap-2 ${isAi ? "flex-row" : "flex-row-reverse"} items-end`}
              >
                <div
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isAi ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                  }`}
                >
                  {isAi ? <Bot className="size-4" /> : <User className="size-4" />}
                </div>

                <div
                  className={`relative max-w-[85%] rounded-2xl p-3 text-sm shadow-sm ${
                    isAi
                      ? "rounded-bl-none border border-border bg-card text-foreground"
                      : "rounded-br-none bg-primary text-primary-foreground"
                  }`}
                >
                  {m.imageUrl && (
                    <div className="mb-2 overflow-hidden rounded-xl border border-border/50">
                      <img src={m.imageUrl} alt="مرفق" className="max-h-60 w-full object-cover" />
                    </div>
                  )}
                  <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                  <div
                    className={`mt-1 flex items-center justify-between text-[10px] ${
                      isAi ? "text-muted-foreground" : "text-primary-foreground/70"
                    }`}
                  >
                    <span>{m.time}</span>
                    {isAi && (
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(m.text);
                          toast.success("تم نسخ الإجابة");
                        }}
                        className="hover:text-primary"
                        title="نسخ"
                      >
                        <Copy className="size-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Bot className="size-4 animate-bounce text-primary" />
              <span>جاري التفكير وتحضير الإجابة... أبشر يا بطل ✨</span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* صندوق الإدخال وإرسال الرسائل */}
        <div className="mt-2 rounded-2xl border border-border bg-card p-2 shadow-sm">
          {selectedImage && (
            <div className="relative mb-2 inline-block">
              <img src={selectedImage} alt="معاينة" className="size-16 rounded-lg object-cover" />
              <button
                onClick={() => setSelectedImage(null)}
                className="absolute -left-1 -top-1 rounded-full bg-destructive p-0.5 text-white"
              >
                <X className="size-3" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-1.5">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={handleImageSelect}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-9 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => fileInputRef.current?.click()}
              title="ارفع صورة أو مسألة"
            >
              <ImagePlus className="size-5" />
            </Button>

            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={isGeneratingImage ? "اكتب وصف الصورة اللي عايز تصممها..." : "اسألني عن مسألة، كود، تلخيص درس، أو كتاب..."}
              className="min-h-[40px] max-h-24 resize-none border-0 bg-transparent p-2 text-sm focus-visible:ring-0"
              rows={1}
            />

            <Button
              type="button"
              size="icon"
              disabled={loading || (!input.trim() && !selectedImage)}
              onClick={() => handleSend()}
              className="size-9 shrink-0 rounded-xl"
            >
              <Send className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
