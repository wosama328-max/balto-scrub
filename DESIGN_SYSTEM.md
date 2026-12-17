# Design System — بالطو واسكراب / BALTO & SCRUB

> نظام التصميم الرسمي لمتجر الملابس الطبية. مبنية على هوية بيضاء نظيفة
> مع الأخضر المستخرج من الشعار الرسمي كلون تمييز (Accent) — مش بيغرق
> الصفحة أبدًا.
>
> كل القيم هنا مستخرجة حرفيًا من الكود (`src/app/globals.css`) — انسخ
> والتزم بيها في أي برنامج تاني.

---

## 1. فلسفة التصميم

| المبدأ | التطبيق |
|---|---|
| الأبيض هو الأساس | الخلفيات بيضاء، الأخضر للتمييز فقط (أزرار، شارات، حالات نشطة) |
| نصوص داكنة عالية التباين | النص الأساسي `#111111` على أبيض — قراءة مريحة للعين |
| حواف حادة واحترافية | راديوس صغير (6–16px) — مفيش شكل "فقاعي" |
| ظلال خفيفة جدًا | الظل وظيفي فقط (فصل الكارت عن الخلفية) مش زخرفي |
| اتجاه RTL أولًا | كل شيء بالعربية من اليمين لليسار — استخدم خصائص منطقية (`start/end`) |

---

## 2. الألوان

### 2.1 ألوان الهوية (Brand)

| الـ Token | HEX | RGB | الاستخدام |
|---|---|---|---|
| `brand` | `#C8F000` | `200 240 0` | أخضر الشعار — الأزرار الأساسية، الحالات النشطة، التحديد (::selection). **يُكتب عليه نص داكن `#111111` دائمًا** |
| `brand-strong` | `#B5E000` | `181 224 0` | Hover للأزرار الخضراء |
| `brand-dark` | `#9DBD00` | `157 189 0` | Pressed / Active للأزرار |
| `brand-soft` | `#F4FFD1` | `244 255 209` | خلفيات الصبّة الرقيقة: العنصر المحدد، الشارات، الأشرطة |
| `brand-ink` | `#65750A` | `101 117 10` | النص الأخضر المقروء على الأبيض (روابط، عناوين فرعية، أيقونات) |
| `brand-line` | `#DBEA71` | `219 234 113` | حدود خضراء (hover على الأزرار الثانوية، focus) |

### 2.2 المحايد (Neutrals)

| الـ Token | HEX | RGB | الاستخدام |
|---|---|---|---|
| `ink` | `#111111` | `17 17 17` | النص الأساسي، العناوين |
| `muted` | `#6B7280` | `107 114 128` | النص الثانوي (أوصاف، تسميات، placeholders) |
| `surface` | `#F7F8F6` | `247 248 246` | خلفية الصفحات في الأدمن، بلاطات الصور، الهوفر الفاتح |
| `line` | `#E5E7EB` | `229 231 235` | كل الحدود والفواصل |
| `white` | `#FFFFFF` | `255 255 255` | خلفية الكروت والفورمز |

### 2.3 ألوان الحالة (Status)

| الـ Token | HEX | RGB | الاستخدام |
|---|---|---|---|
| `success` | `#16A34A` | `22 163 74` | نجاح — طلب مؤكد، عنصر نشط، بادج أخضر |
| `danger` | `#DC2626` | `220 38 38` | خطأ — حذف، نفاد المخزون، رسائل خطأ |
| `warning` | `#D97706` | `217 119 6` | تحذير — مخزون منخفض، مراجعة مطلوبة |
| `info` | `#2563EB` | `37 99 235` | معلومات محايدة |
| `violet` | `#7C3AED` | `124 58 237` | تصنيفات بصرية إضافية |
| `cyan` | `#0E7490` | `14 116 144` | تصنيفات بصرية إضافية |

### 2.4 قواعد استخدام الألوان

- النصوص **فوق** `brand` أو `brand-soft`: دايمًا `ink` — ممنوع الأبيض على الأخضر الفاتح.
- `danger`/`warning`/`success` تظهر نصوصًا أو حدودًا بشفافية: `text/30` حدود، `bg/5..10` خلفيات.
- زر الخطر الأساسي: خلفية `danger` بنص أبيض.
- لا تستخدم أكثر من لون حالة واحد في نفس الكارت إلا لضرورة.

---

## 3. الخطوط (Typography)

| الخاصية | القيمة |
|---|---|
| عائلة الخط | **IBM Plex Sans Arabic** (Google Fonts) + `"Segoe UI", system-ui, sans-serif` احتياطي |
| الأرقام | **لاتينية دائمًا** (`numberingSystem: "latn"`) حتى في النصوص العربية |
| اتجاه الصفحة | `rtl`، `lang="ar"` |

### السُلّم المطبعي

| العنصر | الحجم | الوزن |
|---|---|---|
| عنوان الصفحة الرئيسي (Hero) | `text-4xl/5xl` (36→48px) | `bold` (700) |
| عنوان صفحة (h1) | `text-2xl sm:text-3xl` (24→30px) | `bold` |
| عنوان قسم (h2) | `text-lg` → `text-xl` (18→20px) | `bold` |
| عنوان كارت (h3) | `text-sm..base` (14→16px) | `semibold`/`bold` |
| نص أساسي | `text-sm` → `text-base` (14→16px) | `regular` |
| نص ثانوي/تسميات | `text-xs` (12px) | `medium` |
| نص ضئيل (أرقام الكروت) | `text-[10px]/text-[11px]` | `semibold` |
| أرقام الأسعار والإحصائيات | أي حجم | `bold` + `tabular-nums` |

---

## 4. الحدود والزوايا والظلال

### Radii

| الـ Token | القيمة | الاستخدام |
|---|---|---|
| `rounded-md` | `0.375rem` (6px) | عناصر صغيرة (بلاطات رقم، صور مصغرة) |
| `rounded-lg` | `0.5rem` (8px) | الأزرار، حقول الإدخال، الأزرار العلوية للرسم البياني |
| `rounded-xl` | `0.75rem` (12px) | الكروت، المودالات، أقسام الفورم |
| `rounded-2xl` | `1rem` (16px) | عناصر بارزة كبيرة (Hero frame) |
| `rounded-full` | `999px` | البادجات، الصبّة الرأسية للسكرول بار، صفحات عناصر دائرية |

### Shadows

| الـ Token | القيمة | الاستخدام |
|---|---|---|
| `shadow-card` | `0 1px 2px rgb(17 17 17 / 0.04)` | الكارت العادي |
| `shadow-card-hover` | `0 6px 20px rgb(17 17 17 / 0.08)` | الكارت عند الهفر / المودال |

### الحدود

- عرض واحد فقط: `1px`.
- لون الحدود الافتراضي `line`، وعند الهفر على العناصر التفاعلية `brand-line`.

---

## 5. التخطيط والمسافات

### الحاوية الرئيسية (Container)

```css
.container-page {
  margin-inline: auto;
  width: 100%;
  max-width: 80rem; /* 1280px — max-w-7xl */
  padding-inline: 1rem;   /* موبايل */
  /* 1.5rem (24px) من sm  و  2rem (32px) من lg */
}
```

### السكيل المسافي

استخدم سكيل Tailwind القياسي ب multiplicities of 4px:
`4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 56 / 64 / 80px`
(`1 / 2 / 3 / 4 / 5 / 6 / 8 / 10 / 14 / 16 / 20`).

### نقاط التوقف (Breakpoints) — Tailwind الافتراضي

| الاسم | من | يستخدم عادة لـ |
|---|---|---|
| `sm` | 640px | صفّان من الأكارت تتحول لأعمدة |
| `md` | 768px | إخفاء القايمة الجانبية، ظهور الجدول بدل الكروت |
| `lg` | 1024px | السايدبار الثابت (أدمن)، شبكة 4 أعمدة، grid-cols-2 للمحتوى |
| `xl` | 1280px | أعمدة إضافية |
| `2xl` | 1536px | نادرًا |

### الشبكات الشائعة

- شبكة المنتجات: `2 أعمدة (موبايل) → 3 (md) → 4 (xl)` بفجوة `12–16px`.
- كروت الإحصائيات: `2 → 4` أعمدة.
- قسم المحتوى الرئيسي: `grid lg:grid-cols-2` بفجوة `32–56px`.

---

## 6. المكوّنات (Component Specs)

### 6.1 الأزرار (Buttons)

القاعدة: `rounded-lg font-semibold transition-all` + أيقونة 18px مع فجوة 8px.

| الـ Variant | الشكل |
|---|---|
| `primary` | خلفية `brand`، نص `ink` — hover: `brand-strong` — active: `brand-dark` + إنزال 1px |
| `secondary` | خلفية بيضاء + حدود `line`، نص `ink` — hover: حدود `brand-line` ونص `brand-ink` |
| `ghost` | شفاف، نص `ink/70` — hover: خلفية `surface` |
| `danger` | خلفية `danger`، نص أبيض — hover: `danger/90` |
| `outline-danger` | حدود `danger/40`، نص `danger` — hover: خلفية `danger/5` |

| الـ Size | الارتفاع | الأفقي | الخط |
|---|---|---|---|
| `sm` | 36px | 16px | 14px |
| `md` (افتراضي) | 44px | 20px | 14px |
| `lg` | 48px | 28px | 16px |
| `icon` | 40px × 40px | — | — |

الحالات: `disabled` → شفافية 50% + منع المؤشر. أثناء التحميل تظهر أيقونة سبنر مكان/بجانب النص.

### 6.2 البادجات (Badges)

حبّة (pill): `rounded-full`، حدود 1px، padding أفقي 10px ورأسي 2px، خط 12px `semibold`.

| الـ Variant | الخلفية | الحدود | النص |
|---|---|---|---|
| `neutral` | `surface` | `line` | `muted` |
| `brand` | `brand-soft` | `brand-line` | `brand-ink` |
| `success` | `success/10` | `success/30` | `success` |
| `danger` | `danger/10` | `danger/30` | `danger` |
| `warning` | `warning/10` | `warning/30` | `warning` |
| `info` | `info/10` | `info/30` | `info` |
| `violet` / `cyan` | `/10` | `/30` | بالتوافق |

### 6.3 حقول الإدخال (Inputs)

```css
.input-base {
  width: 100%;
  border-radius: 8px;          /* rounded-lg */
  border: 1px solid #e5e7eb;   /* line */
  background: #ffffff;
  padding: 10px 16px;
  font-size: 14px;
  color: #111111;
  placeholder: #9ca3af;
  transition: colors;
}
.input-base:focus {
  border-color: #dbea71;               /* brand-line */
  box-shadow: 0 0 0 2px rgb(200 240 0 / 0.3);  /* ring brand/30 */
  outline: none;
}
.input-base:disabled {
  background: #f7f8f6;  /* surface */
  opacity: 0.6;
  cursor: not-allowed;
}
```

- التسمية فوق الحقل: 14px `medium` بلون `ink`، والنجمة `*` بالأحمر بعد النص.
- رسالة الخطأ تحت الحقل: 12px `medium` بلون `danger` + حدود الحقل `danger/60`.
- التلميح (hint) تحت الحقل: 12px بلون `muted`.
- Textarea: نفس الستايل بحد أدنى ارتفاع 96px.

### 6.4 الكروت (Cards)

```css
.card-surface {
  border-radius: 12px;                    /* rounded-xl */
  border: 1px solid #e5e7eb;
  background: #ffffff;
  box-shadow: 0 1px 2px rgb(17 17 17 / 0.04);
}
```

- الهيدر الداخلي: عنوان `bold` + حدود سفلية `line` + padding `20–24px`.
- داخل الكارت: أقسام بفجوة `20px`، وعناوين فرعية 14px `bold`.

### 6.5 جداول الأدمن (Tables)

| العنصر | الستايل |
|---|---|
| رأس العمود `th` | 12px `semibold` بلون `muted`، padding 12px، بدون التفاف، من اليسار/البداية |
| خلية `td` | 14px بلون `ink`، padding 14px رأسي، بدون التفاف |
| الصفوف | فواصل `line/70`، hover بخلفية `surface/60` |
| الجدول نفسه | داخل `card-surface` مع تمرير أفقي على الشاشات الصغيرة |

### 6.6 المودالات (Modals)

- طبقة تعتيم: `rgb(17 17 17 / 0.4)` فوق كامل الشاشة، الإغلاق بالضغط عليها أو Escape.
- الصندوق: أبيض، `rounded-xl`، `shadow-card-hover`، padding 24px، عرض أقصى `28rem` (المودالات الصغيرة `24rem`).
- العنوان: 18px `bold`، الوصف تحته 14px بلون `muted`، زر إغلاق (X) 20px أعلى اليسار (end في RTL).
- الفوتر: أزرار متساوية العرض بفجوة 12px.
- الحالات الصغيرة (تأكيد حذف): نفس البنية بعرض `max-w-sm`.

### 6.7 عناصر إضافية

- **البادج النصي للأسعار**: السعر الحالي `bold` بـ `brand-ink`، السعر القديم شطب بـ `muted` (حجم أصغر).
- **شريط إعلان** أعلى الموقع: خلفية `brand` بنص `ink`، 14px `semibold`.
- **صفحة الصيانة**: مركزية بالكامل، خلفية بيضاء، شعار + رسالة، اللمسة الخضراء في العنوان فقط.
- **شريط تحميل المسار** (Route loading): خط رفيع 2-3px أخضر يمر أعلى الشاشة:
  `animation: translateX(350% → -350%) / 1.2s ease-in-out infinite`.

---

## 7. الأيقونات

- المكتبة: **Lucide** (`lucide-react`).
- الحجم الافتراضي 18px (`size-4.5`)، 16px داخل الجداول والنصوص الصغيرة، 20px للأزرار الرئيسية للهيدر.
- السماكة الافتراضية (stroke) كما هي — لا تُغامق.
- الأيقونة دائمًا `aria-hidden` مع نص/label بجانبها.

---

## 8. الحالات التفاعلية (States)

| الحالة | القاعدة |
|---|---|
| Focus (كيبورد) | `outline: 2px solid #65750A; outline-offset: 2px` — على كل شيء |
| Focus داخل حقول الإدخال | حدود `brand-line` + ring `brand/30` (بدل الأوتلاين) |
| Hover على كارت | حدود `brand-line` أو ظل `card-hover` + تكبير صورة 1.03 بنعومة 500ms |
| Active على زر أساسي | `brand-dark` + إزاحة 1px لأسفل |
| Disabled | شفافية 50%، خلفية `surface` للحقول، منع المؤشر |
| التحديد بالنص | خلفية `brand` بنص `ink` |
| Skeleton (تحميل) | مستطيل `surface` بومضة `animate-pulse` |
| Spinner | دائرة `Loader2` بتدور — داخل الأزرار أثناء الإرسال |

---

## 9. السكرول بار (Scrollbar)

```css
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: #ffffff; }
::-webkit-scrollbar-thumb {
  background: #d1d5db;
  border-radius: 999px;
  border: 2px solid #ffffff;
}
```

---

## 10. الكود الجاهز للنسخ

### 10.1 CSS Variables

```css
:root {
  /* Brand */
  --color-brand: #c8f000;
  --color-brand-strong: #b5e000;
  --color-brand-dark: #9dbd00;
  --color-brand-soft: #f4ffd1;
  --color-brand-ink: #65750a;
  --color-brand-line: #dbea71;

  /* Neutrals */
  --color-ink: #111111;
  --color-muted: #6b7280;
  --color-surface: #f7f8f6;
  --color-line: #e5e7eb;

  /* Status */
  --color-success: #16a34a;
  --color-danger: #dc2626;
  --color-warning: #d97706;
  --color-info: #2563eb;
  --color-violet: #7c3aed;
  --color-cyan: #0e7490;

  /* Typography */
  --font-sans: "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif;

  /* Radii */
  --radius-md: 0.375rem;
  --radius-lg: 0.5rem;
  --radius-xl: 0.75rem;
  --radius-2xl: 1rem;

  /* Shadows */
  --shadow-card: 0 1px 2px rgb(17 17 17 / 0.04);
  --shadow-card-hover: 0 6px 20px rgb(17 17 17 / 0.08);
}
```

### 10.2 Tailwind CSS v4 (`@theme`)

```css
@import "tailwindcss";

@theme {
  --color-brand: #c8f000;
  --color-brand-strong: #b5e000;
  --color-brand-dark: #9dbd00;
  --color-brand-soft: #f4ffd1;
  --color-brand-ink: #65750a;
  --color-brand-line: #dbea71;

  --color-ink: #111111;
  --color-muted: #6b7280;
  --color-surface: #f7f8f6;
  --color-line: #e5e7eb;

  --color-success: #16a34a;
  --color-danger: #dc2626;
  --color-warning: #d97706;
  --color-info: #2563eb;
  --color-violet: #7c3aed;
  --color-cyan: #0e7490;

  --font-sans: "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif;

  --radius-md: 0.375rem;
  --radius-lg: 0.5rem;
  --radius-xl: 0.75rem;
  --radius-2xl: 1rem;

  --shadow-card: 0 1px 2px rgb(17 17 17 / 0.04);
  --shadow-card-hover: 0 6px 20px rgb(17 17 17 / 0.08);
}
```

### 10.3 Tailwind v3 (`tailwind.config.js`) — لو البرنامج التاني على v3

```js
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#C8F000",
          strong: "#B5E000",
          dark: "#9DBD00",
          soft: "#F4FFD1",
          ink: "#65750A",
          line: "#DBEA71",
        },
        ink: "#111111",
        muted: "#6B7280",
        surface: "#F7F8F6",
        line: "#E5E7EB",
        success: "#16A34A",
        danger: "#DC2626",
        warning: "#D97706",
        info: "#2563EB",
        violet: "#7C3AED",
        cyan: "#0E7490",
      },
      borderRadius: {
        md: "0.375rem",
        lg: "0.5rem",
        xl: "0.75rem",
        "2xl": "1rem",
      },
      boxShadow: {
        card: "0 1px 2px rgb(17 17 17 / 0.04)",
        "card-hover": "0 6px 20px rgb(17 17 17 / 0.08)",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Arabic"', '"Segoe UI"', "system-ui", "sans-serif"],
      },
    },
  },
};
```

---

## 11. أمثلة تركيب (Do / Don't)

| ✅ اعمل | ❌ متعملش |
|---|---|
| زر أساسي أخضر `#C8F000` بنص أسود | نص أبيض على الأخضر الفاتح |
| الأخضر في زر/بادج واحد بالقسم | خلفيات خضراء تغطي أقسام كاملة |
| حدود 1px `line` لكل حاجة | حدود 2px+ أو ظلال متعددة |
| راديوس 8px للأزرار و12px للكروت | راديوس 24px+ (شكل فقاعي) |
| خط واحد IBM Plex Sans Arabic لكل الأوزان | خلط أكثر من عائلة خطوط |
| أخطاء بـ `danger` وتحذيرات بـ `warning` | استخدام أحمر للأشياء غير الخطيرة |
