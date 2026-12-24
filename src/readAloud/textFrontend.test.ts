import { describe, expect, it } from "vitest";
import { bookReadAloudLang, detectParagraphLang } from "./language";
import { normalizeArabic, normalizeEnglish } from "./normalize";
import {
  arabicCardinal,
  englishCardinal,
  englishYear,
  numberToWords,
} from "./numbers";
import { sentenceAtProgress, splitSentences } from "./sentences";

describe("detectParagraphLang", () => {
  it("routes by dominant script", () => {
    expect(detectParagraphLang("وصلت العبّارة متأخرة كعادتها.", "en")).toBe(
      "ar",
    );
    expect(detectParagraphLang("The ferry was late.", "ar")).toBe("en");
  });

  it("falls back to the book's language for mixed or letterless text", () => {
    expect(detectParagraphLang("Salma قالت hello مرحبا", "ar")).toBe("ar");
    expect(detectParagraphLang("Salma قالت hello مرحبا", "en")).toBe("en");
    expect(detectParagraphLang("1948 — ***", "ar")).toBe("ar");
  });

  it("ignores digits and punctuation when counting", () => {
    expect(detectParagraphLang("«عُد إلى البيت» — 1, 2, 3!", "en")).toBe("ar");
  });

  it("maps OPF language tags", () => {
    expect(bookReadAloudLang("ar-EG")).toBe("ar");
    expect(bookReadAloudLang("AR")).toBe("ar");
    expect(bookReadAloudLang("en-US")).toBe("en");
    expect(bookReadAloudLang("fr")).toBe("en");
    expect(bookReadAloudLang(undefined)).toBe("en");
  });
});

describe("numbers", () => {
  it("reads English cardinals", () => {
    expect(englishCardinal(0)).toBe("zero");
    expect(englishCardinal(42)).toBe("forty-two");
    expect(englishCardinal(1_000_000)).toBe("one million");
    expect(englishCardinal(2_305_017)).toBe(
      "two million three hundred five thousand seventeen",
    );
    expect(englishCardinal(-1)).toBeNull();
    expect(englishCardinal(1.5)).toBeNull();
  });

  it("reads English years the spoken way", () => {
    expect(englishYear(1948)).toBe("nineteen forty-eight");
    expect(englishYear(1900)).toBe("nineteen hundred");
    expect(englishYear(1805)).toBe("eighteen oh five");
    expect(englishYear(2005)).toBeNull();
    expect(englishYear(2024)).toBe("twenty twenty-four");
  });

  it("reads Arabic cardinals with number-noun agreement", () => {
    expect(arabicCardinal(1)).toBe("واحد");
    expect(arabicCardinal(11)).toBe("أحد عشر");
    expect(arabicCardinal(12)).toBe("اثنا عشر");
    expect(arabicCardinal(15)).toBe("خمسة عشر");
    expect(arabicCardinal(21)).toBe("واحد وعشرون");
    expect(arabicCardinal(200)).toBe("مئتان");
    expect(arabicCardinal(1000)).toBe("ألف");
    expect(arabicCardinal(2000)).toBe("ألفان");
    expect(arabicCardinal(3000)).toBe("ثلاثة آلاف");
    expect(arabicCardinal(11_000)).toBe("أحد عشر ألفًا");
    expect(arabicCardinal(100_000)).toBe("مئة ألف");
    expect(arabicCardinal(103_000)).toBe("مئة وثلاثة آلاف");
    expect(arabicCardinal(1948)).toBe("ألف وتسعمئة وثمانية وأربعون");
    expect(arabicCardinal(5_000_000)).toBe("خمسة ملايين");
  });

  it("handles separators, decimals and refusals", () => {
    expect(numberToWords("1,250", "en")).toBe("one thousand two hundred fifty");
    expect(numberToWords("3.14", "en")).toBe("three point one four");
    expect(numberToWords("2.5", "ar")).toBe("اثنان فاصلة خمسة");
    expect(numberToWords("1948", "en", { asYear: true })).toBe(
      "nineteen forty-eight",
    );
    expect(numberToWords("1,948", "en", { asYear: true })).toBe(
      "one thousand nine hundred forty-eight",
    );
    expect(numberToWords("12a", "en")).toBeNull();
    expect(numberToWords("9999999999999", "en")).toBeNull();
  });
});

describe("normalizeArabic", () => {
  const words = { numbersAsWords: true };
  const digits = { numbersAsWords: false };

  it("removes tatweel, invisibles and Quranic marks but keeps tashkeel", () => {
    expect(normalizeArabic("الســـلام‏عليكم", digits)).toBe("السلامعليكم");
    expect(normalizeArabic("قُلْ هُوَۚ", digits)).toBe("قُلْ هُوَ");
  });

  it("folds presentation forms to base letters", () => {
    // U+FEDF U+FEE0 U+FE8E is a shaped "لا"-style sequence.
    expect(normalizeArabic("ﻟﻤﺎ", digits)).toBe("لما");
  });

  it("converts Arabic-Indic digits, then spells them when asked", () => {
    expect(normalizeArabic("عام ١٩٤٨", digits)).toBe("عام 1948");
    expect(normalizeArabic("عام ١٩٤٨", words)).toBe(
      "عام ألف وتسعمئة وثمانية وأربعون",
    );
    expect(normalizeArabic("نسبة ٥٠٪", words)).toBe("نسبة خمسون بالمئة");
  });

  it("collapses whitespace", () => {
    expect(normalizeArabic("  كلمة \n\t كلمة  ", digits)).toBe("كلمة كلمة");
  });
});

describe("normalizeEnglish", () => {
  const words = { numbersAsWords: true };
  const digits = { numbersAsWords: false };

  it("straightens quotes, expands ellipses and dashes", () => {
    expect(normalizeEnglish("“Come home…” she said — quietly", digits)).toBe(
      '"Come home..." she said, quietly',
    );
  });

  it("expands common abbreviations", () => {
    expect(normalizeEnglish("Mr. Hale met Dr. Ross on St. James", digits)).toBe(
      "Mister Hale met Doctor Ross on Saint James",
    );
  });

  it("reads years and percentages", () => {
    expect(normalizeEnglish("In 1948, 50% left.", words)).toBe(
      "In nineteen forty-eight, fifty percent left.",
    );
    expect(normalizeEnglish("In 1948, 50% left.", digits)).toBe(
      "In 1948, 50% left.",
    );
  });
});

describe("sentences", () => {
  const en = "The ferry was late. Salma stood at the edge! Did she wait?";
  const ar = "وصلت العبّارة متأخرة. هل انتظرت سلمى؟ نعم.";

  it("tiles the paragraph with no gaps", () => {
    for (const [text, lang] of [
      [en, "en"],
      [ar, "ar"],
    ] as const) {
      const spans = splitSentences(text, lang);
      expect(spans.length).toBe(3);
      expect(spans[0].start).toBe(0);
      expect(spans[spans.length - 1].end).toBe(text.length);
      for (let i = 1; i < spans.length; i++)
        expect(spans[i].start).toBe(spans[i - 1].end);
    }
  });

  it("estimates the spoken sentence from progress", () => {
    const spans = splitSentences(en, "en");
    expect(sentenceAtProgress(spans, 0)).toBe(0);
    expect(sentenceAtProgress(spans, 0.5)).toBe(1);
    expect(sentenceAtProgress(spans, 1)).toBe(2);
    expect(sentenceAtProgress([], 0.5)).toBe(-1);
  });
});
