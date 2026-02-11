"use client";

import { useState, useEffect } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { X, Search } from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@headlessui/react";
import type { TicketWorkflowStep } from "@/lib/db/models/Ticket";
import { SURAHS } from "@/lib/mushaf/surahData";

const ticketSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  workflowStep: z.enum(["sabq", "sabqi", "manzil"]),
  rangeMode: z.enum(["juz", "surah"]),
  juzNumber: z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().min(1).max(30).optional()),
  surahNumber: z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().min(1).max(114).optional()),
  surahName: z.string().optional(),
  startAyahNumber: z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().min(1).optional()),
  endAyahNumber: z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), z.number().min(1).optional()),
  notes: z.string().optional(),
  audioUrl: z.string().url("Invalid URL").optional().or(z.literal("")),
  homeworkReferenceId: z.string().optional(),
});

type TicketFormData = z.infer<typeof ticketSchema>;

type StudentOption = {
  id: string;
  name: string;
  email: string;
};

type HomeworkOption = {
  id: string;
  title: string;
  type?: string;
  range?: string;
  dueDate?: string;
};

type CreateTicketModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function CreateTicketModal({ isOpen, onClose, onSuccess }: CreateTicketModalProps) {
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetchingStudents, setFetchingStudents] = useState(false);
  const [homeworkOptions, setHomeworkOptions] = useState<HomeworkOption[]>([]);
  const [fetchingHomework, setFetchingHomework] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    watch,
  } = useForm<TicketFormData>({
    resolver: zodResolver(ticketSchema) as Resolver<TicketFormData>,
    defaultValues: {
      workflowStep: "sabq",
      rangeMode: "juz",
    },
  });

  useEffect(() => {
    if (isOpen) {
      fetchStudents();
    }
  }, [isOpen]);

  const fetchStudents = async () => {
    setFetchingStudents(true);
    try {
      const token = localStorage.getItem("token");
      const response = await fetch("/api/students", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await response.json();
      if (response.ok) {
        const studentsList = result.data || result.students || [];
        const formattedStudents: StudentOption[] = studentsList.map((s: any) => ({
          id: s._id,
          name: s.userId?.fullName || "Unknown",
          email: s.userId?.email || "",
        }));
        setStudents(formattedStudents);
      } else {
        console.error("Failed to load students:", result.message);
        toast.error(result.message || "Failed to load students");
      }
    } catch (error) {
      console.error("Failed to load students");
    } finally {
      setFetchingStudents(false);
    }
  };

  const filteredStudents = students.filter(
    (student) =>
      student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      student.email.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const onSubmit = async (data: TicketFormData) => {
    setLoading(true);
    try {
      const token = localStorage.getItem("token");
      const payload: Record<string, unknown> = {
        studentId: data.studentId,
        workflowStep: data.workflowStep,
        notes: data.notes || undefined,
        audioUrl: data.audioUrl || undefined,
        homeworkReferenceId: data.homeworkReferenceId || undefined,
      };
      if (data.rangeMode === "juz" && typeof data.juzNumber === "number" && !isNaN(data.juzNumber) && data.juzNumber >= 1 && data.juzNumber <= 30) {
        payload.recitationRange = { juzNumber: data.juzNumber };
      } else if (data.rangeMode === "surah" && typeof data.surahNumber === "number" && !isNaN(data.surahNumber) && data.surahNumber >= 1 && data.surahNumber <= 114) {
        const surah = SURAHS.find((s) => s.id === data.surahNumber);
        payload.recitationRange = {
          surahNumber: data.surahNumber,
          surahName: surah?.englishName ?? data.surahName,
          startAyahNumber: data.startAyahNumber ?? undefined,
          endAyahNumber: data.endAyahNumber ?? undefined,
        };
      }
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Failed to create ticket");
      }

      toast.success("Ticket created successfully!");
      reset();
      setSearchQuery("");
      onSuccess();
      onClose();
    } catch (error) {
      toast.error((error as Error).message || "Failed to create ticket");
    } finally {
      setLoading(false);
    }
  };

  const selectedStudentId = watch("studentId");

  // Fetch homework assignments when student is selected
  useEffect(() => {
    if (selectedStudentId) {
      fetchHomeworkAssignments(selectedStudentId);
    } else {
      setHomeworkOptions([]);
    }
  }, [selectedStudentId]);

  const fetchHomeworkAssignments = async (studentId: string) => {
    setFetchingHomework(true);
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(`/api/assignments/student/${studentId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const result = await response.json();
      if (response.ok) {
        const assignments = result.data || [];
        // Filter assignments with homework enabled, sort by creation date (newest first)
        const homeworkAssignments = assignments
          .filter((a: any) => a.homework?.enabled)
          .slice(0, 10) // Get recent 10
          .map((a: any) => {
            // Generate title from homework items
            let title = "Homework Assignment";
            if (a.homework?.items && a.homework.items.length > 0) {
              const firstItem = a.homework.items[0];
              if (firstItem.type && firstItem.range) {
                const rangeText = `${firstItem.range.from.surah}:${firstItem.range.from.ayah} - ${firstItem.range.to.surah}:${firstItem.range.to.ayah}`;
                title = `${firstItem.type.toUpperCase()}: ${rangeText}`;
              }
            }
            return {
              id: a._id,
              title,
              type: a.homework?.items?.[0]?.type || "homework",
              range: a.homework?.items?.[0]?.range
                ? `${a.homework.items[0].range.from.surah}:${a.homework.items[0].range.from.ayah} - ${a.homework.items[0].range.to.surah}:${a.homework.items[0].range.to.ayah}`
                : undefined,
            };
          });
        setHomeworkOptions(homeworkAssignments);
      } else {
        console.error("Failed to load homework:", result.message);
        setHomeworkOptions([]);
      }
    } catch (error) {
      console.error("Failed to load homework assignments");
      setHomeworkOptions([]);
    } finally {
      setFetchingHomework(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />

      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="w-full max-w-lg rounded-lg bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
            <Dialog.Title className="text-lg font-semibold text-neutral-900">
              Create Recitation Ticket
            </Dialog.Title>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="p-6">
            <div className="space-y-4">
              {/* Student Selection */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Student *</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    placeholder="Search students..."
                    className="w-full rounded-lg border border-neutral-200 bg-white py-2 pl-10 pr-4 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-neutral-200">
                  {fetchingStudents ? (
                    <div className="py-4 text-center text-sm text-neutral-500">Loading students...</div>
                  ) : filteredStudents.length === 0 ? (
                    <div className="py-4 text-center text-sm text-neutral-500">No students found</div>
                  ) : (
                    filteredStudents.map((student) => (
                      <label
                        key={student.id}
                        className="flex cursor-pointer items-center gap-2 border-b border-neutral-100 p-3 last:border-b-0 hover:bg-neutral-50"
                      >
                        <input
                          {...register("studentId")}
                          type="radio"
                          value={student.id}
                          className="text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="flex-1">
                          <p className="text-sm font-medium text-neutral-900">{student.name}</p>
                          <p className="text-xs text-neutral-500">{student.email}</p>
                        </div>
                      </label>
                    ))
                  )}
                </div>
                {errors.studentId && (
                  <p className="mt-1 text-xs text-red-600">{errors.studentId.message}</p>
                )}
              </div>

              {/* Workflow Step */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Workflow Step *</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      {...register("workflowStep")}
                      type="radio"
                      value="sabq"
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm">Sabq</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      {...register("workflowStep")}
                      type="radio"
                      value="sabqi"
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm">Sabqi</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      {...register("workflowStep")}
                      type="radio"
                      value="manzil"
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm">Manzil</span>
                  </label>
                </div>
              </div>

              {/* Range: Juz or Surah Toggle */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Recitation Range</label>
                <div className="mb-3 flex gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      {...register("rangeMode")}
                      type="radio"
                      value="juz"
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm">Juz</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      {...register("rangeMode")}
                      type="radio"
                      value="surah"
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm">Surah</span>
                  </label>
                </div>
                {watch("rangeMode") === "juz" ? (
                  <select
                    {...register("juzNumber", { valueAsNumber: true })}
                    className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">Select Juz (1–30)</option>
                    {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                      <option key={j} value={j}>
                        Juz {j}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-2">
                    <select
                      {...register("surahNumber", { valueAsNumber: true })}
                      className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="">Select Surah</option>
                      {SURAHS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id}. {s.englishName}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        {...register("startAyahNumber", { valueAsNumber: true })}
                        type="number"
                        min={1}
                        placeholder="Start Ayah"
                        className="rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <input
                        {...register("endAyahNumber", { valueAsNumber: true })}
                        type="number"
                        min={1}
                        placeholder="End Ayah (optional)"
                        className="rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Notes</label>
                <textarea
                  {...register("notes")}
                  rows={4}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="Enter any notes about this recitation..."
                />
              </div>

              {/* Audio URL */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-neutral-700">Audio URL (Optional)</label>
                <input
                  {...register("audioUrl")}
                  type="url"
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  placeholder="https://..."
                />
                {errors.audioUrl && <p className="mt-1 text-xs text-red-600">{errors.audioUrl.message}</p>}
              </div>

              {/* Homework Reference */}
              {selectedStudentId && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-neutral-700">Homework Reference (Optional)</label>
                  {fetchingHomework ? (
                    <div className="py-2 text-sm text-neutral-500">Loading homework assignments...</div>
                  ) : homeworkOptions.length === 0 ? (
                    <p className="py-2 text-sm text-neutral-500">No homework assignments found for this student</p>
                  ) : (
                    <select
                      {...register("homeworkReferenceId")}
                      className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="">No homework reference</option>
                      {homeworkOptions.map((hw) => (
                        <option key={hw.id} value={hw.id}>
                          {hw.title} {hw.range ? `(${hw.range})` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="mt-1 text-xs text-neutral-500">
                    Link this ticket to a homework assignment for context
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !selectedStudentId}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? "Creating..." : "Create Ticket"}
              </button>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
