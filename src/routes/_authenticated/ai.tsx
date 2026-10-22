import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, Send, ImagePlus, X, Bot, User, Code, BookOpen, Lightbulb, Copy, Check } from "lucide-react";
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
      { name: "description", content: "مساعدك الذكي لشرح الدروس وحل المسائل وقراءة الصور وكتابة الأكواد." },
      { property: "og:title", content: "المساعد الذكي | منصتك" },
      { property: "og:description", content: "اسأل أي شيء في دراستك أو برمجتك والـ AI هيساعدك فوراً." },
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

function AiChatPage() {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "ai",
      text: "أهلاً بيك يا بطل! أبشر يا حبيبي.. أنا معاك في أي وقت: مسألة صعبة، صفحة عايز تلخصها، كود محتاج تفهمه، أو رسمة عايز تصممها. ارفع صورتك أو اكتبلي اللي في بالك ومن عيوني هظبطهالك! ✨",
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [input, setInput] = useState("");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const callAi = useServerFn(askAiAssistant);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("حجم الصورة كبير، اختار صورة أقل من 5 ميجا");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSelectedImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || input;
    if (!textToSend.trim() && !selectedImage) return;

    const userMsg: ChatMessage = {
      id: Math.random().toString(),
      sender: "user",
      text: textToSend,
      imageUrl: selectedImage || undefined,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    const imgPayload = selectedImage;
    setSelectedImage(null);
    setLoading(true);

    try {
      const res = await callAi({
        data: {
          message: textToSend,
          imageBase64: imgPayload || undefined,
          mode: isGeneratingImage ? "image" : "chat",
        },
      });

      const aiMsg: ChatMessage = {
        id: Math.random().toString(),
        sender: "ai",
        text: res.reply,
        imageUrl: res.imageUrl,
        time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, aiMsg]);
      setIsGeneratingImage(false);
    } catch {
      toast.error("حدث خطأ في الاتصال، حاول مرة أخرى");
    } finally {
      setLoading(false);
    }
  };

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("تم نسخ النص!");
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <AppShell>
      <div className="mx-auto flex h-[calc(100vh-8.5rem)] max-w-2xl flex-col bg-background p-2 sm:p-4">
        {/* الهيدر */}
        <div className="mb-3 flex items-center justify-between rounded-2xl border border-primary/20 bg-card/80 p-3.5 shadow-sm backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-tr from-primary to-accent text-primary-foreground shadow-sm">
              <Sparkles className="size-5 animate-pulse" />
            </div>
            <div>
              <h1 className="text-base font-bold text-foreground">ذكاء منصتك ✨</h1>
              <p className="text-xs text-muted-foreground">شرح، تلخيص، حل مسائل، وأكواد (أبشر يا حبيبي!)</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant={isGeneratingImage ? "default" : "outline"}
            onClick={() => setIsGeneratingImage(!isGeneratingImage)}
            className="h-8 gap-1.5 rounded-full text-xs"
          >
            🎨 {isGeneratingImage ? "وضع الرسم مفعل" : "توليد صورة"}
          </Button>
        </div>

        {/* الأسئلة السريعة للمساعدة */}
        {messages.length <= 2 && (
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1 text-xs">
            <button
              onClick={() => handleSend("لخص لي أهم نقاط الدرس ده")}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:bg-muted"
            >
              <BookOpen className="size-3.5 text-primary" />
              لخص لي درس
            </button>
            <button
              onClick={() => handleSend("اكتب لي كود بايثون بسيط يشرح الفكرة")}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:bg-muted"
            >
              <Code className="size-3.5 text-accent" />
              اكتب لي كود
            </button>
            <button
              onClick={() => handleSend("اشرح لي فكرة السؤال ده بطريقة سهلة")}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:bg-muted"
            >
              <Lightbulb className="size-3.5 text-warning" />
              حل مسألة
            </button>
          </div>
        )}

        {/* قائمة الرسائل */}
        <div className="flex-1 space-y-4 overflow-y-auto px-1 py-2">
          {messages.map((m) => {
            const isAi = m.sender === "ai";
            return (
              <div
                key={m.id}
                className={`flex gap-2.5 ${isAi ? "flex-row" : "flex-row-reverse"} items-end`}
              >
                <div
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isAi
                      ? "bg-gradient-to-tr from-primary to-accent text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {isAi ? <Bot className="size-4" /> : profile?.full_name?.[0] || <User className="size-4" />}
                </div>

                <div
                  className={`relative max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm sm:max-w-[75%] ${
                    isAi
                      ? "rounded-bl-none border border-border bg-card text-foreground"
                      : "rounded-br-none bg-primary text-primary-foreground"
                  }`}
                >
                  {m.imageUrl && (
                    <img
                      src={m.imageUrl}
                      alt="صورة مرفقة"
                      className="mb-2 max-h-60 rounded-xl object-contain shadow-sm"
                    />
                  )}
                  <p className="whitespace-pre-wrap">{m.text}</p>

                  <div className="mt-1 flex items-center justify-between gap-2 text-[10px] opacity-70">
                    <span>{m.time}</span>
                    {isAi && (
                      <button
                        onClick={() => copyText(m.text, m.id)}
                        className="flex items-center gap-1 transition-opacity hover:opacity-100"
                        title="نسخ الرد"
                      >
                        {copiedId === m.id ? <Check className="size-3" /> : <Copy className="size-3" />}
                        <span>نسخ</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Bot className="size-4 animate-spin text-primary" />
              <span>أبشر يا غالي، بفكّر وبجهّزلك الحل الآن... ✨</span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* شريط الإدخال */}
        <div className="mt-2 space-y-2">
          {selectedImage && (
            <div className="relative inline-block">
              <img
                src={selectedImage}
                alt="معاينة"
                className="size-16 rounded-lg border border-primary/30 object-cover"
              />
              <button
                onClick={() => setSelectedImage(null)}
                className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full bg-destructive text-white"
              >
                <X className="size-3" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-2xl border border-input bg-card p-1.5 shadow-sm">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImageSelect}
              accept="image/*"
              className="hidden"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              className="size-9 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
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
              placeholder={
                isGeneratingImage
                  ? "اكتب وصف الصورة اللي عايزني أرسمهالك..."
                  : "اسأل أي سؤال، ارفع مسألة، أو اطلب كود..."
              }
              rows={1}
              className="min-h-[40px] resize-none border-0 bg-transparent p-2 text-sm focus-visible:ring-0"
            />

            <Button
              type="button"
              disabled={loading || (!input.trim() && !selectedImage)}
              onClick={() => handleSend()}
              className="size-9 shrink-0 rounded-xl p-0"
            >
              <Send className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
