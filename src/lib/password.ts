/** Password policy: English letters only, 8+ chars, upper + lower + digit + symbol. */
export interface PasswordRule {
  label: string;
  ok: boolean;
}

export function passwordRules(pw: string): PasswordRule[] {
  return [
    { label: "٨ أحرف على الأقل", ok: pw.length >= 8 },
    { label: "بالإنجليزية فقط (بدون حروف عربية أو مسافات)", ok: pw.length > 0 && /^[\x21-\x7E]+$/.test(pw) },
    { label: "حرف كابيتال واحد على الأقل (A-Z)", ok: /[A-Z]/.test(pw) },
    { label: "حرف صغير واحد على الأقل (a-z)", ok: /[a-z]/.test(pw) },
    { label: "رقم واحد على الأقل (0-9)", ok: /\d/.test(pw) },
    { label: "رمز واحد على الأقل (@ # $ ! % ...)", ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export function isStrongPassword(pw: string) {
  return passwordRules(pw).every((r) => r.ok);
}

/** Returns an Arabic error message when the password is weak, otherwise null. */
export function passwordError(pw: string): string | null {
  const failed = passwordRules(pw).filter((r) => !r.ok);
  if (failed.length === 0) return null;
  return `كلمة المرور مش قوية — ${failed.map((f) => f.label).join("، ")}`;
}
