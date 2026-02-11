"use client";

import { useState, useRef, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { X, Info } from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@headlessui/react";
import { AudioRecorder } from "./AudioRecorder";
import {
  TAJWEED_RULES,
  TAJWEED_EXPLANATIONS,
  getTajweedRulesForType,
  getTajweedExplanationForType,
  MADD_TYPES,
  HOLD_REQUIRED_TYPES,
  FOCUS_LETTERS_TYPES,
} from "@/constants/tajweedRules";

const mistakeSchema = z.object({
  type: z.string().min(1, "Mistake type is required"),
  category: z.enum(["tajweed", "letter", "stop", "memory", "other", "atkees"]),
  page: z.number().min(1).max(604),
  surah: z.number().min(1).max(114).optional(),
  ayah: z.number().min(1).optional(),
  wordIndex: z.number().min(0),
  letterIndex: z.number().min(0).optional(),
  position: z.object({
    x: z.number(),
    y: z.number(),
  }),
  tajweedData: z
    .object({
      stretchCount: z.number().min(0).max(6).optional(),
      holdRequired: z.boolean().optional(),
      focusLetters: z.array(z.string()).optional(),
      tajweedRule: z.string().optional(),
      teacherNote: z.string().optional(),
      subtype: z.string().optional(),
      specificLetter: z.string().optional(),
    })
    .optional(),
  note: z.string().optional(),
  audioUrl: z.string().url().optional().or(z.literal("")),
});

// Enhanced schema with conditional validation for Tajweed
const createTajweedSchema = (mistakeType: string) => {
  const baseSchema = mistakeSchema;
  
  if (MADD_TYPES.includes(mistakeType)) {
    return baseSchema.refine(
      (data) => {
        if (data.category === "tajweed" && data.tajweedData) {
          return data.tajweedData.stretchCount !== undefined && data.tajweedData.stretchCount >= 2;
        }
        return true;
      },
      {
        message: "Stretch count is required for Madd mistakes (minimum 2 harakah)",
        path: ["tajweedData", "stretchCount"],
      }
    );
  }
  
  return baseSchema;
};

type MistakeFormData = z.infer<typeof mistakeSchema>;

type MarkMistakeModalProps = {
  isOpen: boolean;
  onClose: () => void;
  page: number;
  wordIndex: number;
  letterIndex?: number;
  selectedLetter?: string;
  wordText?: string;
  position?: { x: number; y: number };
  surah?: number;
  ayah?: number;
  /** All words in the current ayah (for complete ayah selection) */
  ayahWords?: Array<{ wordIndex: number; wordText: string }>;
  onSave: (data: MistakeFormData | MistakeFormData[]) => Promise<void>;
};

const mistakeTypes = [
  { value: "madd", category: "tajweed", label: "Madd (Stretch)" },
  { value: "ghunnah", category: "tajweed", label: "Ghunnah (Nasalization)" },
  { value: "idgham", category: "tajweed", label: "Idgham (Assimilation)" },
  { value: "ikhfa", category: "tajweed", label: "Ikhfa (Concealment)" },
  { value: "qalqalah", category: "tajweed", label: "Qalqalah (Echo)" },
  { value: "wrong_letter", category: "letter", label: "Wrong Letter" },
  { value: "missing_letter", category: "letter", label: "Missing Letter" },
  { value: "extra_letter", category: "letter", label: "Extra Letter" },
  { value: "wrong_stop", category: "stop", label: "Wrong Stop" },
  { value: "missing_stop", category: "stop", label: "Missing Stop" },
  { value: "memory_error", category: "memory", label: "Memory Error" },
  { value: "atkees", category: "atkees", label: "Atkees" },
  { value: "hesitation", category: "other", label: "Hesitation" },
  { value: "other", category: "other", label: "Other" },
];

// Helper function to parse focus letters from comma-separated string
const parseFocusLetters = (input: string): string[] => {
  if (!input || input.trim() === "") return [];
  return input
    .split(",")
    .map((letter) => letter.trim())
    .filter((letter) => letter.length > 0);
};

// Helper function to format focus letters for display
const formatFocusLetters = (letters: string[]): string => {
  return letters.join(", ");
};

export function MarkMistakeModal({
  isOpen,
  onClose,
  page,
  wordIndex,
  letterIndex,
  selectedLetter,
  wordText,
  position,
  surah,
  ayah,
  ayahWords = [],
  onSave,
}: MarkMistakeModalProps) {
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string>("");
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [selectCompleteWord, setSelectCompleteWord] = useState(letterIndex === undefined);
  const [selectCompleteAyah, setSelectCompleteAyah] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
    reset,
    setValue,
    trigger,
  } = useForm<MistakeFormData>({
    resolver: zodResolver(mistakeSchema),
    defaultValues: {
      page,
      wordIndex,
      letterIndex: selectCompleteWord ? undefined : letterIndex,
      position: position || { x: 0, y: 0 },
      surah,
      ayah,
      category: "other",
    },
  });

  // Update letterIndex when selection mode changes
  useEffect(() => {
    if (selectCompleteAyah) {
      // Ayah selection: clear letterIndex (word-level for all words in ayah)
      setValue("letterIndex", undefined);
      setSelectCompleteWord(false);
    } else if (selectCompleteWord) {
      // Word selection: clear letterIndex
      setValue("letterIndex", undefined);
    } else if (letterIndex !== undefined) {
      // Character selection: use specific letter
      setValue("letterIndex", letterIndex);
    }
  }, [selectCompleteWord, selectCompleteAyah, letterIndex, setValue]);

  const selectedType = watch("type");
  const selectedCategory = watch("category");
  const selectedMistakeType = mistakeTypes.find((t) => t.value === selectedType);
  const tajweedRulesForType = selectedType ? getTajweedRulesForType(selectedType) : [];
  const tajweedExplanation = selectedType ? getTajweedExplanationForType(selectedType) : undefined;
  const tajweedData = watch("tajweedData");

  // Auto-set category when type changes
  useEffect(() => {
    if (selectedMistakeType) {
      setValue("category", selectedMistakeType.category as any);
    }
  }, [selectedMistakeType, setValue]);

  // Handle focus letters input change
  const handleFocusLettersChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const letters = parseFocusLetters(e.target.value);
    setValue("tajweedData.focusLetters", letters);
  };

  // Get current focus letters as string for input
  const focusLettersString = tajweedData?.focusLetters ? formatFocusLetters(tajweedData.focusLetters) : "";

  // Check if current mistake type requires specific fields
  const isMaddType = MADD_TYPES.includes(selectedType);
  const requiresHold = HOLD_REQUIRED_TYPES.includes(selectedType);
  const canHaveFocusLetters = FOCUS_LETTERS_TYPES.includes(selectedType);
  const isStretchingType = selectedType === "stretching" || selectedType === "madd";
  const isHoldingType = selectedType === "holding";
  const isHeavyLetterType = selectedType === "heavy_letter";
  const isLightLetterType = selectedType === "light_letter" || selectedType === "light_l";

  const handleAudioRecorded = (blob: Blob, url: string) => {
    setAudioBlob(blob);
    setAudioUrl(url);
    setValue("audioUrl", url);
  };

  const handleAudioRemoved = () => {
    setAudioBlob(null);
    setAudioUrl("");
    setValue("audioUrl", "");
  };

  const onSubmit = async (data: MistakeFormData) => {
    try {
      // Validate Tajweed-specific requirements
      if (isTajweed) {
        // For Madd types, stretch count is required
        if (isMaddType && (!data.tajweedData?.stretchCount || data.tajweedData.stretchCount < 2)) {
          toast.error("Stretch count is required for Madd mistakes (minimum 2 harakah)");
          return;
        }
      }

      // Upload audio if recorded
      let finalAudioUrl = data.audioUrl || "";
      if (audioBlob && !finalAudioUrl.startsWith("/uploads/") && !finalAudioUrl.startsWith("blob:")) {
        setIsUploadingAudio(true);
        try {
          const formData = new FormData();
          formData.append("audio", audioBlob, `mistake-${Date.now()}.webm`);

          const token = localStorage.getItem("token");
          const uploadResponse = await fetch("/api/upload/audio", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            body: formData,
          });

          if (!uploadResponse.ok) {
            const errorData = await uploadResponse.json();
            throw new Error(errorData.error || "Failed to upload audio");
          }

          const uploadData = await uploadResponse.json();
          finalAudioUrl = uploadData.url;
        } catch (uploadError) {
          console.error("Audio upload error:", uploadError);
          toast.error((uploadError as Error).message || "Failed to upload audio");
          setIsUploadingAudio(false);
          return;
        } finally {
          setIsUploadingAudio(false);
        }
      }

      // If "Select complete ayah" is checked, batch all mistakes into a single API call
      if (selectCompleteAyah && surah && ayah && ayahWords && ayahWords.length > 0) {
        const baseData: MistakeFormData & { wordText?: string } = {
          ...data,
          audioUrl: finalAudioUrl,
          tajweedData: isTajweed ? data.tajweedData : undefined,
          letterIndex: undefined, // Word-level for all words
          surah,
          ayah,
        };

        // Create array of all mistakes for batch saving
        const batchMistakes: (MistakeFormData & { wordText?: string })[] = ayahWords.map((ayahWord) => ({
          ...baseData,
          wordIndex: ayahWord.wordIndex,
          wordText: ayahWord.wordText,
          position: position || { x: 0, y: 0 }, // Use clicked word position for all
        }));

        // Save all mistakes in a single batch call
        try {
          await onSave(batchMistakes);
          toast.success(`Mistake marked for complete ayah (${ayahWords.length} words)`);
        } catch (saveError) {
          // Error already handled in handleMistakeMark, just don't close modal
          console.error("Error saving batch mistakes:", saveError);
          return; // Don't close modal or reset form on error
        }
      } else {
        // Single word or character mistake
        const submitData: MistakeFormData & { wordText?: string } = {
          ...data,
          audioUrl: finalAudioUrl,
          tajweedData: isTajweed ? data.tajweedData : undefined,
          letterIndex: selectCompleteWord ? undefined : data.letterIndex,
        };
        if (wordText) submitData.wordText = wordText;

        try {
          await onSave(submitData);
        } catch (saveError) {
          // Error already handled in handleMistakeMark, just don't close modal
          console.error("Error saving mistake:", saveError);
          return; // Don't close modal or reset form on error
        }
      }

      // Only reset and close if save was successful
      reset();
      setAudioUrl("");
      setAudioBlob(null);
      setSelectCompleteWord(letterIndex === undefined);
      setSelectCompleteAyah(false);
      onClose();
    } catch (error) {
      console.error("Unexpected error in onSubmit:", error);
      toast.error((error as Error).message || "Failed to save mistake");
      // Don't close modal on error so user can retry
    }
  };

  const isTajweed = selectedCategory === "tajweed";

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />

      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="w-full max-w-2xl rounded-lg bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
            <Dialog.Title className="text-lg font-semibold text-neutral-900">Mark Mistake</Dialog.Title>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="max-h-[calc(100vh-200px)] overflow-y-auto p-6">
            <div className="space-y-4">
              {/* Selection Options: Complete Word / Complete Ayah */}
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-indigo-700">
                  Selection Scope
                </p>
                <div className="space-y-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectCompleteWord}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSelectCompleteWord(checked);
                        if (checked) {
                          setSelectCompleteAyah(false);
                        }
                      }}
                      className="mt-0.5 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="flex-1">
                      <span className="text-sm font-medium text-neutral-900">Select Complete Word</span>
                      <p className="text-xs text-neutral-600 mt-0.5">
                        Mark the entire word as a mistake (all letters in the word)
                      </p>
                    </div>
                  </label>

                  {surah && ayah && (
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectCompleteAyah}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSelectCompleteAyah(checked);
                          if (checked) {
                            setSelectCompleteWord(false);
                          }
                        }}
                        className="mt-0.5 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="text-sm font-medium text-neutral-900">Select Complete Ayah</span>
                        <p className="text-xs text-neutral-600 mt-0.5">
                          Mark the entire verse (ayah) as a mistake - all {ayahWords.length > 0 ? `${ayahWords.length} words` : "words"} in Surah {surah}, Ayah {ayah}
                        </p>
                      </div>
                    </label>
                  )}

                  {!selectCompleteWord && !selectCompleteAyah && letterIndex !== undefined && (
                    <div className="rounded-md bg-blue-50 p-2 text-xs text-blue-700">
                      Currently selected: <strong>Character</strong> (Letter {letterIndex + 1} of word)
                    </div>
                  )}
                </div>
              </div>

              {/* Selected Word - Large Arabic at top */}
              {wordText && (
                <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-center">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wider text-neutral-500">
                    {selectCompleteAyah ? "Selected Ayah" : "Selected Word"}
                  </p>
                  {selectCompleteAyah && ayahWords && ayahWords.length > 0 ? (
                    <div className="space-y-2">
                      <p 
                        className="text-2xl text-neutral-900" 
                        dir="rtl"
                        style={{
                          fontFamily: "'QPC V1', 'Amiri Quran', 'Cairo', 'Tajawal', serif",
                          fontFeatureSettings: '"liga" 1, "kern" 1',
                          textRendering: "optimizeLegibility",
                          lineHeight: 1.8,
                        }}
                      >
                        {[...ayahWords].reverse().map((w) => w?.wordText || "").filter(Boolean).join("\u2009")}
                      </p>
                      <p className="text-xs text-neutral-500">
                        {ayahWords.length} word{ayahWords.length !== 1 ? "s" : ""} in this ayah
                      </p>
                    </div>
                  ) : (
                    <p 
                      className="text-3xl text-neutral-900" 
                      dir="rtl"
                      style={{
                        fontFamily: "'QPC V1', 'Amiri Quran', 'Cairo', 'Tajawal', serif",
                        fontFeatureSettings: '"liga" 1, "kern" 1',
                        textRendering: "optimizeLegibility",
                        lineHeight: 1.8,
                      }}
                    >
                      {wordText}
                    </p>
                  )}
                </div>
              )}

              {/* Selected Word Info */}
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-neutral-900">
                    {selectCompleteAyah ? (
                      <>
                        Page {page}, Complete Ayah
                        {surah && ayah && ` - Surah ${surah}, Ayah ${ayah}`}
                        {ayahWords.length > 0 && ` (${ayahWords.length} words)`}
                      </>
                    ) : (
                      <>
                        Page {page}, Word {wordIndex + 1}
                        {letterIndex !== undefined && !selectCompleteWord && (
                          <span className="text-primary">, Letter {letterIndex + 1}</span>
                        )}
                        {surah && ayah && ` - Surah ${surah}, Ayah ${ayah}`}
                      </>
                    )}
                  </p>
                  
                  {selectedLetter && letterIndex !== undefined && !selectCompleteWord && !selectCompleteAyah && (
                    <div className="flex items-center gap-2 rounded-md bg-blue-50 p-2">
                      <span className="text-xs text-neutral-500">Selected Letter:</span>
                      <span 
                        className="text-2xl text-blue-700" 
                        dir="rtl"
                        style={{
                          fontFamily: "'QPC V1', 'Amiri Quran', 'Cairo', 'Tajawal', serif",
                          fontFeatureSettings: '"liga" 1, "kern" 1',
                          textRendering: "optimizeLegibility",
                        }}
                      >
                        {selectedLetter}
                      </span>
                      <span className="text-xs text-neutral-500">
                        (Letter {letterIndex + 1} of {wordText?.length || 0})
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Mistake Type */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Mistake Type *</label>
                <select
                  {...register("type")}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  <option value="">Select mistake type</option>
                  {mistakeTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
                {errors.type && <p className="mt-1 text-xs text-red-600">{errors.type.message}</p>}
              </div>

              {/* Category (auto-set, but can be overridden) */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Category *</label>
                <select
                  {...register("category")}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  <option value="tajweed">Tajweed</option>
                  <option value="letter">Letter</option>
                  <option value="stop">Stop</option>
                  <option value="memory">Memory</option>
                  <option value="atkees">Atkees</option>
                  <option value="other">Other</option>
                </select>
              </div>

              {/* Tajweed-specific fields */}
              {isTajweed && (
                <div className="space-y-4 rounded-lg border border-blue-200 bg-blue-50 p-4">
                  <div className="flex items-start justify-between">
                    <h4 className="text-sm font-semibold text-blue-900">Tajweed Details</h4>
                    {tajweedExplanation && (
                      <div className="group relative">
                        <Info className="h-4 w-4 text-blue-600 cursor-help" />
                        <div className="absolute right-0 top-6 z-10 hidden w-64 rounded-lg border border-neutral-200 bg-white p-3 text-xs shadow-lg group-hover:block">
                          <p className="font-semibold text-neutral-900 mb-1">{tajweedExplanation.title}</p>
                          <p className="text-neutral-600 mb-2">{tajweedExplanation.description}</p>
                          <div className="mt-2">
                            <p className="font-medium text-neutral-700 mb-1">Common Mistakes:</p>
                            <ul className="list-disc list-inside space-y-0.5 text-neutral-600">
                              {tajweedExplanation.commonMistakes.map((mistake, idx) => (
                                <li key={idx}>{mistake}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="mt-2 pt-2 border-t border-neutral-200">
                            <p className="font-medium text-neutral-700 mb-1">Correct Practice:</p>
                            <p className="text-neutral-600">{tajweedExplanation.correctPractice}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Tajweed Rule Selection */}
                  {tajweedRulesForType.length > 0 && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Tajweed Rule *
                      </label>
                      <select
                        {...register("tajweedData.tajweedRule")}
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="">Select rule</option>
                        {tajweedRulesForType.map((rule) => (
                          <option key={rule.id} value={rule.id}>
                            {rule.name}
                            {rule.description && ` - ${rule.description}`}
                          </option>
                        ))}
                      </select>
                      {errors.tajweedData?.tajweedRule && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.tajweedData.tajweedRule.message}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Subtype Selection - For Stretching (Madd) */}
                  {isStretchingType && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Stretching Subtype *
                      </label>
                      <select
                        {...register("tajweedData.subtype")}
                        onChange={(e) => {
                          const subtype = e.target.value;
                          setValue("tajweedData.subtype", subtype);
                          // Extract stretch count from subtype
                          if (subtype.includes("2 Harakah")) {
                            setValue("tajweedData.stretchCount", 2);
                          } else if (subtype.includes("4 Harakah")) {
                            setValue("tajweedData.stretchCount", 4);
                          } else if (subtype.includes("6 Harakah")) {
                            setValue("tajweedData.stretchCount", 6);
                          }
                        }}
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="">Select subtype</option>
                        <option value="2 Harakah">2 Harakah</option>
                        <option value="4 Harakah">4 Harakah</option>
                        <option value="6 Harakah">6 Harakah</option>
                        <option value="Natural Madd">Natural Madd</option>
                        <option value="Connected Madd">Connected Madd</option>
                        <option value="Separate Madd">Separate Madd</option>
                      </select>
                      {errors.tajweedData?.subtype && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.tajweedData.subtype.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500">
                        Select the specific stretching subtype
                      </p>
                    </div>
                  )}

                  {/* Stretch Count (Harakah) - For Madd types (fallback if subtype not used) */}
                  {isMaddType && !isStretchingType && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Stretch Count (Harakah) *
                      </label>
                      <select
                        {...register("tajweedData.stretchCount", {
                          required: "Stretch count is required for Madd",
                          valueAsNumber: true,
                        })}
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="">Select harakah count</option>
                        <option value={2}>2 Harakah (Natural Madd)</option>
                        <option value={4}>4 Harakah (Secondary Madd)</option>
                        <option value={6}>6 Harakah (Necessary Madd)</option>
                      </select>
                      {errors.tajweedData?.stretchCount && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.tajweedData.stretchCount.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500">
                        Select the required duration for this madd type
                      </p>
                    </div>
                  )}

                  {/* Subtype Selection - For Holding */}
                  {isHoldingType && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Holding Subtype *
                      </label>
                      <select
                        {...register("tajweedData.subtype")}
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="">Select subtype</option>
                        <option value="Too Short">Too Short</option>
                        <option value="Too Long">Too Long</option>
                        <option value="Inconsistent">Inconsistent</option>
                      </select>
                      {errors.tajweedData?.subtype && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.tajweedData.subtype.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500">
                        Select the specific holding issue
                      </p>
                    </div>
                  )}

                  {/* Specific Letter Selection - For Heavy Letter */}
                  {isHeavyLetterType && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Specific Heavy Letter *
                      </label>
                      <select
                        {...register("tajweedData.specificLetter")}
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        <option value="">Select letter</option>
                        <option value="ص">ص (Sad)</option>
                        <option value="ض">ض (Dad)</option>
                        <option value="ط">ط (Ta)</option>
                        <option value="ظ">ظ (Za)</option>
                        <option value="خ">خ (Kha)</option>
                        <option value="غ">غ (Ghayn)</option>
                        <option value="ق">ق (Qaf)</option>
                      </select>
                      {errors.tajweedData?.specificLetter && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.tajweedData.specificLetter.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500">
                        Select the specific heavy letter that was mispronounced
                      </p>
                    </div>
                  )}

                  {/* Specific Letter Selection - For Light Letter */}
                  {isLightLetterType && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Specific Light Letter *
                      </label>
                      <input
                        type="text"
                        {...register("tajweedData.specificLetter")}
                        placeholder="Enter Arabic letter (e.g., ل، ر، ن)"
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-arabic text-right focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        dir="rtl"
                      />
                      {errors.tajweedData?.specificLetter && (
                        <p className="mt-1 text-xs text-red-600">
                          {errors.tajweedData.specificLetter.message}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-neutral-500">
                        Enter the specific light letter that was mispronounced
                      </p>
                    </div>
                  )}

                  {/* Hold Required - For Idgham, Iqlab, Ikhfa, Ghunnah */}
                  {requiresHold && (
                    <div className="rounded-md border border-blue-100 bg-blue-50 p-3">
                      <label className="flex items-center gap-2">
                        <input
                          {...register("tajweedData.holdRequired")}
                          type="checkbox"
                          className="rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div>
                          <span className="text-xs font-medium text-neutral-700">Hold Required (Ghunnah)</span>
                          <p className="text-xs text-neutral-500 mt-0.5">
                            This rule requires a nasal sound (ghunnah) lasting 2 harakah
                          </p>
                        </div>
                      </label>
                    </div>
                  )}

                  {/* Focus Letters - For applicable types */}
                  {canHaveFocusLetters && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Focus Letters {tajweedRulesForType.length > 0 && "(if applicable)"}
                      </label>
                      <input
                        type="text"
                        value={focusLettersString}
                        onChange={handleFocusLettersChange}
                        placeholder="e.g., ن، م، ي، و or ب، ت، ث"
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <p className="mt-1 text-xs text-neutral-500">
                        Enter Arabic letters this rule applies to, separated by commas (e.g., "ن، م" or "ب، ت، ث")
                      </p>
                      {tajweedRulesForType.length > 0 && tajweedData?.tajweedRule && (
                        <p className="mt-1 text-xs text-blue-600">
                          Suggested letters for selected rule:{" "}
                          {tajweedRulesForType
                            .find((r) => r.id === tajweedData.tajweedRule)
                            ?.letters?.join(", ") || "N/A"}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Teacher Note (Tajweed-specific) */}
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Teacher Note (Tajweed-specific)
                    </label>
                    <textarea
                      {...register("tajweedData.teacherNote")}
                      rows={3}
                      className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      placeholder="Explain the specific Tajweed issue, what the student did wrong, and how to correct it..."
                    />
                    <p className="mt-1 text-xs text-neutral-500">
                      Provide detailed feedback about this specific Tajweed mistake
                    </p>
                  </div>
                </div>
              )}

              {/* Notes */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Notes</label>
                <textarea
                  {...register("note")}
                  rows={3}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="Enter any additional notes about this mistake..."
                />
              </div>

              {/* Audio Recording */}
              <AudioRecorder
                onAudioRecorded={handleAudioRecorded}
                onAudioRemoved={handleAudioRemoved}
                initialAudioUrl={audioUrl || undefined}
                maxDuration={120}
              />
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-neutral-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUploadingAudio}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUploadingAudio ? "Uploading Audio..." : "Save Mistake"}
              </button>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
