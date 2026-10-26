import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Sparkles,
  Send,
  Paperclip,
  X,
  Bot,
  User,
  Code,
  BookOpen,
  Lightbulb,
  Copy,
  Plus,
  History,
  Trash2,
  Mic,
  MicOff,
  FileText,
} from "lucide-react";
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
      { name: "description", content: "مساعدك الذكي لشرح الدروس وحل المسائل وتلخيص الملفات والـ PDF." },
      { property: "og:title", content: "المساعد الذكي | منصتك" },
      { property: "og:description", content: "اسأل أي شيء في دراستك أو كتب ومذكرات المنصة وسيجيبك المساعد فوراً." },
    ],
  }),
  component: AiChatPage,
});

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  images?: string[];
  time: string;
}

interface ChatSession {
  id: string;
  title: string;
  date: string;
  messages: ChatMessage[];
}

const STORAGE_KEY = "mansitk_ai_chat_sessions_v2";

function AiChatPage() {
  const { profile } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  const callAi = useServerFn(askAiAssistant);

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

    startNewChat();
  }, []);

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
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (err) {
        console.warn("تعذر حفظ المحادثة في الذاكرة لتجاوز المساحة", err);
      }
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
      text: `أهلاً بيك يا ${profile?.name || "بطل"}! أنا رفيقك الدراسي في منصتك: تقدر تسألني في أي مسألة، ترفع حتى 20 صورة أو ملف PDF أو فيديو للشرح، وهلخصه وأشرحهولك خطوة بخطوة ✨`,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    const newSession: ChatSession = {
      id: newId,
      title: "محادثة جديدة",
      date: new Date().toLocaleDateString("ar-EG"),
      messages: [welcomeMsg],
    };

    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newId);
    setMessages([welcomeMsg]);
    setShowHistory(false);
  };

  const deleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const filtered = sessions.filter((s) => s.id !== id);
    setSessions(filtered);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    } catch {}
    if (activeSessionId === id) {
      if (filtered.length > 0) {
        setActiveSessionId(filtered[0].id);
        setMessages(filtered[0].messages);
      } else {
        startNewChat();
      }
    }
  };

  // معالجة رفع صور متعددة، فيديو، أو مستندات
  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (selectedImages.length + files.length > 20) {
      toast.error("الحد الأقصى للمرفقات هو 20 ملفاً في المرة الواحدة");
      return;
    }

    for (const file of files) {
      if (file.type.startsWith("video/")) {
        toast.info("جاري استخراج لقطة واضحة من الفيديو لتحليلها... 📹");
        const video = document.createElement("video");
        video.src = URL.createObjectURL(file);
        video.muted = true;
        video.playsInline = true;
        video.currentTime = 1;
        video.onseeked = () => {
          const canvas = document.createElement("canvas");
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 360;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frameData = canvas.toDataURL("image/jpeg", 0.85);
            setSelectedImages((prev) => [...prev, frameData]);
            toast.success("تم التقاط شاشة الفيديو بنجاح ✨");
          }
          URL.revokeObjectURL(video.src);
        };
      } else if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setSelectedImages((prev) => [...prev, reader.result as string]);
          }
        };
        reader.readAsDataURL(file);
      } else {
        toast.info(`تم استلام ملف: ${file.name}. للـ PDF يمكنك نسخ النص مباشرة وسيلخصه الـ AI فوراً.`);
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // المايك الصوتي
  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("متصفحك لا يدعم الإملاء الصوتي المباشر");
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ar-EG";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        toast.info("🎙️ المايك شغال.. تحدث وسأكتب كلامك فوراً!");
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
        toast.error("تعذر التقاط الصوت، تأكد من إذن المايك");
      };

      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      toast.error("حدث خطأ أثناء تشغيل المايك");
    }
  };

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || input;
    if (!textToSend.trim() && selectedImages.length === 0) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: textToSend,
      images: selectedImages.length > 0 ? [...selectedImages] : undefined,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    const imagesPayload = [...selectedImages];
    setSelectedImages([]);
    setLoading(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => !m.id.startsWith("welcome"))
        .slice(-6)
        .map((m) => ({
          role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));

      const res = await callAi({
        data: {
          message: textToSend || "يرجى فحص وشرح المرفقات المرفقة",
          imagesBase64: imagesPayload,
          history: historyPayload,
        },
      });

      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: "ai",
        text: res.reply,
        time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages([...nextMessages, aiMsg]);
    } catch (err) {
      console.error(err);
      toast.error("تعذر الاتصال بالمساعد الذكي حالياً");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="flex h-[calc(100vh-4rem)] max-w-7xl mx-auto overflow-hidden">
        {/* شريط السجل الجانبي */}
        <aside
          className={`fixed inset-y-0 right-0 z-40 w-72 bg-card border-l border-border p-4 transition-transform duration-200 md:static md:translate-x-0 ${
            showHistory ? "translate-x-0" : "translate-x-full md:translate-x-0"
          }`}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold flex items-center gap-2 text-foreground">
              <History className="size-5 text-primary" />
              سجل المحادثات
            </h2>
            <Button size="icon" variant="ghost" onClick={startNewChat} title="محادثة جديدة">
              <Plus className="size-5" />
            </Button>
          </div>

          <div className="space-y-2 overflow-y-auto max-h-[calc(100vh-10rem)]">
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveSessionId(s.id);
                  setMessages(s.messages);
                  setShowHistory(false);
                }}
                className={`group flex items-center justify-between p-2.5 rounded-lg cursor-pointer text-sm transition-colors ${
                  s.id === activeSessionId
                    ? "bg-primary/10 text-primary font-medium"
                    : "hover:bg-muted text-muted-foreground"
                }`}
              >
                <span className="truncate flex-1">{s.title || "محادثة"}</span>
                <button
                  onClick={(e) => deleteSession(s.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-destructive transition-opacity"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        {/* منطقة الدردشة */}
        <main className="flex-1 flex flex-col h-full bg-background relative">
          <header className="h-14 border-b border-border flex items-center justify-between px-4">
            <div className="flex items-center gap-2">
              <div className="size-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <Bot className="size-5" />
              </div>
              <div>
                <h1 className="font-bold text-sm">المساعد الذكي لمنصتك</h1>
                <p className="text-[11px] text-muted-foreground">شرح المسائل، تلخيص المواد، والرد الفوري</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="md:hidden"
                onClick={() => setShowHistory(!showHistory)}
              >
                <History className="size-4 ml-1" />
                السجل
              </Button>
              <Button variant="outline" size="sm" onClick={startNewChat}>
                <Plus className="size-4 ml-1" />
                جديدة
              </Button>
            </div>
          </header>

          {/* الرسائل */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 max-w-3xl ${
                  m.sender === "user" ? "mr-auto flex-row-reverse" : "ml-auto"
                }`}
              >
                <div
                  className={`size-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold ${
                    m.sender === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {m.sender === "user" ? <User className="size-4" /> : <Bot className="size-4" />}
                </div>

                <div className="space-y-2 max-w-[85%]">
                  {m.images && m.images.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {m.images.map((img, i) => (
                        <img
                          key={i}
                          src={img}
                          alt="مرفق"
                          className="size-20 rounded-lg object-cover ring-1 ring-border"
                        />
                      ))}
                    </div>
                  )}

                  <div
                    className={`p-3.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                      m.sender === "user"
                        ? "bg-primary text-primary-foreground rounded-tr-none"
                        : "bg-card border border-border text-foreground rounded-tl-none shadow-sm"
                    }`}
                  >
                    {m.text}
                  </div>
                  <span className="text-[10px] text-muted-foreground block px-1">{m.time}</span>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse p-2">
                <Sparkles className="size-4 text-primary animate-spin" />
                <span>جاري التفكير وتحضير الإجابة... أبشر يا بطل ✨</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* إدخال الرسائل */}
          <footer className="p-4 border-t border-border bg-card/50 backdrop-blur">
            {/* عرض مصغرات الملفات المختارة */}
            {selectedImages.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2 p-2 bg-muted/40 rounded-lg">
                {selectedImages.map((img, idx) => (
                  <div key={idx} className="relative inline-block">
                    <img src={img} alt="مرفق" className="size-14 rounded-md object-cover ring-1 ring-border" />
                    <button
                      type="button"
                      onClick={() => setSelectedImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute -top-1 -right-1 bg-destructive text-white rounded-full p-0.5"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2 bg-background border border-border rounded-xl p-2 focus-within:ring-2 focus-within:ring-primary/20">
              <input
                type="file"
                ref={fileInputRef}
                multiple
                accept="image/*,video/*,.pdf"
                className="hidden"
                onChange={handleMediaSelect}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => fileInputRef.current?.click()}
                title="إرفاق صور متعددة، فيديو، أو ملفات"
              >
                <Paperclip className="size-5 text-muted-foreground" />
              </Button>

              <Button
                type="button"
                size="icon"
                variant={isListening ? "default" : "ghost"}
                onClick={toggleListening}
                title="تسجيل صوتي"
              >
                {isListening ? <MicOff className="size-5 text-destructive" /> : <Mic className="size-5 text-muted-foreground" />}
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
                placeholder="اسألني عن مسألة، كود، تلخيص درس، أو كتاب... (أو ارفع صور وملفات)"
                className="min-h-[40px] max-h-32 resize-none border-0 bg-transparent p-2 text-sm focus-visible:ring-0 leading-relaxed"
                rows={1}
              />

              <Button
                type="button"
                size="icon"
                disabled={loading || (!input.trim() && selectedImages.length === 0)}
                onClick={() => handleSend()}
              >
                <Send className="size-4" />
              </Button>
            </div>
          </footer>
        </main>
      </div>
    </AppShell>
  );
}
