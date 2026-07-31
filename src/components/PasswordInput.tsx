import { useState } from "react";
import { Eye, EyeOff, Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { passwordRules } from "@/lib/password";

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  /** Show the live strength checklist under the field. */
  showRules?: boolean;
}

/** Password field with an "show password" toggle (إظهار كلمة المرور). */
export function PasswordInput({
  value,
  onChange,
  placeholder = "كلمة المرور",
  className,
  showRules = false,
}: Props) {
  const [show, setShow] = useState(false);
  const rules = passwordRules(value);
  const allOk = rules.every((r) => r.ok);

  return (
    <div className={className}>
      <div className="relative">
        <Input
          type={show ? "text" : "password"}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pl-10"
          dir="ltr"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
          className="absolute left-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>

      {showRules && (
        <div className="mt-2 space-y-1 rounded-lg bg-surface-2 p-2">
          <p className={`text-xs font-bold ${allOk ? "text-success" : "text-warning"}`}>
            {allOk ? "كلمة المرور قوية ✅" : "كلمة المرور مش قوية — لازم تحتوي على:"}
          </p>
          {rules.map((r) => (
            <p
              key={r.label}
              className={`flex items-center gap-1 text-[11px] ${
                r.ok ? "text-success" : "text-muted-foreground"
              }`}
            >
              {r.ok ? <Check className="size-3" /> : <X className="size-3" />}
              {r.label}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
