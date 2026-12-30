// خلفية الزجاج: حقل ملوّن ضبابي بألوان المنصة (تيل/طوبي/كريمي) بيتحوّل غامق مع الثيم.
// البانلز الزجاجية بتعوم فوقه، وده اللي بيدي الـblur شكله.
export function GlassBackdrop() {
  return (
    <div className="glass-backdrop" aria-hidden="true">
      <span className="glass-blob glass-blob-a" />
      <span className="glass-blob glass-blob-b" />
      <span className="glass-blob glass-blob-c" />
    </div>
  );
}
