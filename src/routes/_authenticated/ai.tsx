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
  Copy,
  Check,
  Plus,
  History,
  Trash2,
  Mic,
  MicOff,
  FileText,
  Video,
  Code2,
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
      { title: "المساعد الذكي «أبو العُريف» | منصتك" },
      { name: "description", content: "رفيقك الدراسي لشرح الدروس والمسائل والأكواد وتلخيص الملفات." },
    ],
  }),
  component: AiChatPage,
});

interface FileItem {
  id: string;
  name: string;
  type: "image" | "pdf" | "video";
  preview?: string;
  content?: string;
}

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  attachments?: FileItem[];
  time: string;
}

interface ChatSession {
  id: string;
  title: string;
  date: string;
  messages: ChatMessage[];
}

const STORAGE_KEY = "mansitk_ai_chat_sessions_v5";

function FormattedMessageContent({ text }: { text: string }) {
  const parts = text.split(/(```[\s\S]*?```)/g);

  const copyBlock = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.success("تم نسخ الكود بنجاح!");
  };

  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {parts.map((part, index) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const lines = part.slice(3, -3).trim().split("\n");
          const firstLine = lines[0].trim();
          const hasLang = /^[a-zA-Z0-9_-]+$/.test(firstLine);
          const lang = hasLang ? firstLine : "code";
          const codeBody = hasLang ? lines.slice(1).join("\n") : lines.join("\n");

          return (
            <div key={index} className="my-2 overflow-hidden rounded-xl border border-border/80 bg-zinc-950 text-zinc-100 shadow-md">
              <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-xs text-zinc-400">
                <span className="flex items-center gap-1.5 font-mono">
                  <Code2 className="size-3.5 text-primary" />
                  {lang}
                </span>
                <button
                  type="button"
                  onClick={() => copyBlock(codeBody)}
                  className="flex items-center gap-1 rounded px-2 py-0.5 hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors"
                >
                  <Copy className="size-3.5" />
                  نسخ الكود
                </button>
              </div>
              <pre className="p-3 font-mono text-xs overflow-x-auto text-left dir-ltr" dir="ltr">
                <code>{codeBody}</code>
              </pre>
            </div>
          );
        }

        return (
          <p key={index} className="whitespace-pre-wrap leading-relaxed">
            {part}
          </p>
        );
      })}
    </div>
  );
}

function AiChatPage() {
  const { profile } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<FileItem[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  const callAi = useServerFn(askAiAssistant);

  const getPersonalizedWelcome = (name?: string) => {
    const studentName = name?.trim() ? `يا ${name.trim()}` : "";
    return `أهلاً ${studentName}، أنا رفيقك «أبو العُريف».\nتستطيع أن تسألني عن أي سؤال أو مسألة في الرياضيات، الفيزياء، الكيمياء، أو البرمجة. كما يمكنك رفع أي صورة، ملف PDF، أو فيديو وسألخصه لك وأشرحه معك خطوة بخطوة وحلله لك.`;
  };

  const startNewChat = (customName?: string) => {
    const newId = Date.now().toString();
    const effectiveName = customName || profile?.name;
    const welcomeMsg: ChatMessage = {
      id: "welcome-" + newId,
      sender: "ai",
      text: getPersonalizedWelcome(effectiveName),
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

  // تحديث رسالة الترحيب باسم المستخدم الحقيقي فور تحميل حسابه
  useEffect(() => {
    if (!profile?.name) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.id.startsWith("welcome") ? { ...m, text: getPersonalizedWelcome(profile.name) } : m
      )
    );
  }, [profile?.name]);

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
      } catch {}
      return updated;
    });
  }, [messages, activeSessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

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

  const extractPdfText = async (file: File): Promise<string> => {
    try {
      const pdfjs = await import("pdfjs-dist");
      const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
      let fullText = "";

      const maxPages = Math.min(pdf.numPages, 30);
      for (let i = 1; i <= maxPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item: any) => item.str || "").join(" ");
        fullText += `\n[صفحة ${i}]:\n${pageText}\n`;
      }
      return fullText.trim();
    } catch (err) {
      console.error("PDF parse error:", err);
      return `[تعذر قراءة نصوص ملف الـ PDF: ${file.name}]`;
    }
  };

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
      const fileId = Math.random().toString(36).substring(7);

      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setAttachedFiles((prev) => [
              ...prev,
              { id: fileId, name: file.name, type: "image", preview: reader.result as string },
            ]);
          }
        };
        reader.readAsDataURL(file);
      } else if (file.type.includes("pdf") || file.name.endsWith(".pdf")) {
        toast.info(`جاري قراءة صفحات PDF: ${file.name}...`);
        const extracted = await extractPdfText(file);
        setAttachedFiles((prev) => [
          ...prev,
          {
            id: fileId,
            name: file.name,
            type: "pdf",
            content: extracted.slice(0, 35000),
          },
        ]);
        toast.success(`تم استخراج نصوص: ${file.name}`);
      } else if (file.type.startsWith("video/")) {
        toast.info(`جاري فحص الفيديو: ${file.name}...`);
        const video = document.createElement("video");
        video.src = URL.createObjectURL(file);
        video.muted = true;
        video.currentTime = 1;
        video.onseeked = () => {
          const canvas = document.createElement("canvas");
          canvas.width = Math.min(video.videoWidth || 640, 800);
          canvas.height = Math.min(video.videoHeight || 360, 450);
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frameData = canvas.toDataURL("image/jpeg", 0.85);
            setAttachedFiles((prev) => [
              ...prev,
              {
                id: fileId,
                name: file.name,
                type: "video",
                preview: frameData,
                content: `[فيديو مرفق باسم "${file.name}"، مدته التقريبية ${Math.round(video.duration || 0)} ثانية]`,
              },
            ]);
            toast.success(`تم إرفاق الفيديو: ${file.name}`);
          }
          URL.revokeObjectURL(video.src);
        };
      } else {
        const reader = new FileReader();
        reader.onload = () => {
          const text = (reader.result as string) || "";
          setAttachedFiles((prev) => [
            ...prev,
            { id: fileId, name: file.name, type: "pdf", content: text.slice(0, 20000) },
          ]);
          toast.success(`تم إرفاق الملف: ${file.name}`);
        };
        reader.readAsText(file);
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("تم نسخ الرد بالكامل!");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("متصفحك لا يدعم الإملاء الصوتي");
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ar-EG";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        toast.info("🎙️ تحدث وسأكتب كلامك فوراً...");
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSend = async () => {
    const textToSend = input.trim();
    if (!textToSend && attachedFiles.length === 0) return;

    const currentAttachments = [...attachedFiles];
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: textToSend || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل.",
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setAttachedFiles([]);
    setLoading(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => !m.id.startsWith("welcome"))
        .slice(-6)
        .map((m) => ({
          role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));

      const imagesPayload = currentAttachments
        .filter((a) => a.preview)
        .map((a) => a.preview as string);

      const filesPayload = currentAttachments
        .filter((a) => a.content)
        .map((a) => ({
          name: a.name,
          type: a.type,
          content: a.content,
        }));

      const res = await callAi({
        data: {
          message: textToSend || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل وبشكل منظم.",
          imagesBase64: imagesPayload,
          fileAttachments: filesPayload,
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
    } catch {
      toast.error("تعذر الاتصال بالمساعد الذكي حالياً");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="relative flex h-[calc(100vh-10rem)] max-w-5xl mx-auto overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {showHistory && (
          <div
            onClick={() => setShowHistory(false)}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs md:hidden"
          />
        )}

        <aside
          className={`fixed inset-y-0 right-0 z-50 w-72 bg-card border-l border-border p-4 transition-transform duration-200 md:static md:z-0 md:translate-x-0 ${
            showHistory ? "translate-x-0 shadow-2xl" : "translate-x-full md:translate-x-0"
          }`}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold flex items-center gap-2 text-foreground text-sm">
              <History className="size-4 text-primary" />
              سجل المحادثات
            </h2>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" className="size-8" onClick={() => startNewChat()} title="محادثة جديدة">
                <Plus className="size-4" />
              </Button>
              <Button size="icon" variant="ghost" className="size-8 md:hidden" onClick={() => setShowHistory(false)}>
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 overflow-y-auto max-h-[calc(100vh-14rem)]">
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveSessionId(s.id);
                  setMessages(s.messages);
                  setShowHistory(false);
                }}
                className={`group flex items-center justify-between p-2 rounded-xl cursor-pointer text-xs transition-colors ${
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
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <main className="flex-1 flex flex-col h-full bg-background/50 relative min-w-0">
          <header className="h-14 border-b border-border flex items-center justify-between px-3 sm:px-4 bg-card/80 backdrop-blur shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Bot className="size-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-bold text-sm leading-tight truncate">المساعد «أبو العُريف»</h1>
                <p className="text-[11px] text-muted-foreground truncate">رفيقك لشرح الدروس والمسائل والأكواد</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs md:hidden"
                onClick={() => setShowHistory(!showHistory)}
              >
                <History className="size-3.5 ml-1" />
                السجل
              </Button>
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => startNewChat()}>
                <Plus className="size-3.5 ml-1" />
                جديد
              </Button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2.5 max-w-3xl ${
                  m.sender === "user" ? "mr-auto flex-row-reverse" : "ml-auto"
                }`}
              >
                <div
                  className={`size-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold ${
                    m.sender === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground border border-border"
                  }`}
                >
                  {m.sender === "user" ? <User className="size-4" /> : <Bot className="size-4" />}
                </div>

                <div className="space-y-1.5 max-w-[88%] sm:max-w-[82%]">
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-1">
                      {m.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-1.5 p-1.5 bg-muted/90 rounded-lg border border-border text-xs shadow-xs"
                        >
                          {att.type === "image" && att.preview ? (
                            <img src={att.preview} alt="مرفق" className="size-10 rounded object-cover" />
                          ) : att.type === "video" ? (
                            <Video className="size-4 text-amber-500" />
                          ) : (
                            <FileText className="size-4 text-primary" />
                          )}
                          <span className="truncate max-w-[130px] font-medium">{att.name}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    className={`p-3.5 rounded-2xl relative group ${
                      m.sender === "user"
                        ? "bg-primary text-primary-foreground rounded-tr-none text-sm"
                        : "bg-card border border-border text-foreground rounded-tl-none shadow-xs"
                    }`}
                  >
                    {m.sender === "ai" ? (
                      <FormattedMessageContent text={m.text} />
                    ) : (
                      <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                    )}

                    {m.sender === "ai" && (
                      <button
                        onClick={() => copyToClipboard(m.text, m.id)}
                        className="absolute top-2 left-2 opacity-0 group-hover:opacity-100 p-1 rounded-md bg-muted/80 hover:bg-muted text-muted-foreground transition-all"
                        title="نسخ الرد كاملاً"
                      >
                        {copiedId === m.id ? <Check className="size-3.5 text-green-500" /> : <Copy className="size-3.5" />}
                      </button>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground block px-1">{m.time}</span>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground p-2">
                <Sparkles className="size-4 text-primary animate-spin" />
                <span>أبو العُريف يقوم بتحليل المعطيات وتحضير الشرح...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <footer className="p-3 sm:p-4 border-t border-border bg-card/80 backdrop-blur">
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2 p-2 bg-muted/60 rounded-xl border border-border/80">
                {attachedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center gap-2 p-1.5 bg-background rounded-lg border border-border shadow-xs text-xs"
                  >
                    {file.type === "image" && file.preview ? (
                      <img src={file.preview} alt="معاينة" className="size-8 rounded object-cover" />
                    ) : file.type === "video" ? (
                      <Video className="size-4 text-amber-500" />
                    ) : (
                      <FileText className="size-4 text-primary" />
                    )}
                    <span className="truncate max-w-[140px] font-medium">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachedFiles((prev) => prev.filter((f) => f.id !== file.id))}
                      className="text-muted-foreground hover:text-destructive p-0.5"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-1.5 bg-background border border-border rounded-2xl p-1.5 sm:p-2 focus-within:ring-2 focus-within:ring-primary/20">
              <input
                type="file"
                ref={fileInputRef}
                multiple
                accept="image/*,video/*,.pdf,.txt,.doc,.docx"
                className="hidden"
                onChange={handleMediaSelect}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-9 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => fileInputRef.current?.click()}
                title="إرفاق صور، PDF، أو فيديو"
              >
                <Paperclip className="size-4.5" />
              </Button>

              <Button
                type="button"
                size="icon"
                variant={isListening ? "default" : "ghost"}
                className="size-9 shrink-0 text-muted-foreground"
                onClick={toggleListening}
                title="تسجيل صوتي"
              >
                {isListening ? <MicOff className="size-4.5 text-destructive" /> : <Mic className="size-4.5" />}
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
                placeholder="اسأل أبو العُريف عن مسألة، كود، تلخيص، أو ارفع ملف..."
                className="min-h-[38px] max-h-32 resize-none border-0 bg-transparent p-2 text-sm focus-visible:ring-0 leading-relaxed"
                rows={1}
              />

              <Button
                type="button"
                size="icon"
                className="size-9 shrink-0"
                disabled={loading || (!input.trim() && attachedFiles.length === 0)}
                onClick={handleSend}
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
