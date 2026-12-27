"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { chartTooltipStyle } from "@/lib/chart-theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAlert } from "@/context/alert-context";
import { colleges } from "@/lib/colleges";
import { useApplicationSettings } from "@/lib/application-settings";
import {
  FileDown,
  Share2,
  Search,
  Filter,
  LayoutDashboard,
  Loader2,
  PieChart as PieChartIcon,
  TrendingUp,
  History,
  ChevronLeft,
  ChevronRight,
  X,
  Trophy,
  ArrowUp,
  ArrowDown,
  ChevronDown,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import * as R from "ramda";

const API_BASE_URL = "/api/v1";

type Faculty = {
  _id: string;
  name: string;
  college: string;
  department: string;
  facultyID: string;
};

type ReportSummary = {
  totalPoints: number;
  count: number;
  avgPoints: number;
  byStatus: { status: string; count: number }[];
  byType: { type: string; points: number }[];
};

type RankingItem = {
  faculty: string;
  rank: number;
  name: string;
  facultyID: string;
  college: string;
  department: string;
  positive: number;
  negative: number;
  total: number;
  count: number;
  records: number;
  pendingPositive: number;
  pendingAppeals: number;
  acceptedAppeals: number;
};

type RankingSummary = {
  faculty: number;
  withScore: number;
  withoutCredits: number;
  average: number;
  highest: number;
  lowest: number;
  pendingPositive: number;
  pendingAppeals: number;
};

type ExportFormat = "excel" | "pdf" | "html";
type ExportSection = "breakdowns" | "records" | "negatives" | "appeals" | "audit";
const EXPORT_SECTIONS: { id: ExportSection; label: string; hint: string; ranking?: boolean; transactions?: boolean }[] =
  [
    { id: "records", label: "Credit records", hint: "Every credit row that matches the filters", transactions: true },
    { id: "breakdowns", label: "Year, college and department summaries", hint: "Totals per group" },
    { id: "negatives", label: "Negative credits", hint: "Recorded and effective deductions" },
    { id: "appeals", label: "Appeal history", hint: "Current and earlier appeal decisions" },
    {
      id: "audit",
      label: "Score calculation sheets",
      hint: "Per-credit workings behind each rank (Excel)",
      ranking: true,
    },
  ];

type ReportData = {
  success: boolean;
  count: number;
  summary?: ReportSummary;
  academicYear?: string;
  yearBreakdown?: { academicYear: string; count: number; positive: number; negative: number; net: number }[];
  collegeBreakdown?: { college: string; count: number; positive: number; negative: number; net: number }[];
  departmentBreakdown?: {
    college: string;
    department: string;
    count: number;
    positive: number;
    negative: number;
    net: number;
  }[];
  negativeCredits?: {
    _id: string;
    title: string;
    academicYear: string;
    status: string;
    createdAt: string;
    originalDeduction: number;
    effectiveDeduction: number;
    impactReason: string;
    facultySnapshot?: { name?: string; facultyID?: string; college?: string; department?: string };
    appeal?: { status?: string; reason?: string; notes?: string; createdAt?: string; updatedAt?: string };
  }[];
  appealHistory?: {
    creditId: string;
    facultyName: string;
    college: string;
    academicYear: string;
    creditTitle: string;
    source: string;
    sequence: number;
    status: string;
    reason: string;
    decisionNotes: string;
    filedAt: string;
    decidedAt: string;
    reviewedBy: string;
  }[];
  appealSummary?: {
    negativeRecords: number;
    recordedDeduction: number;
    effectiveDeduction: number;
    appealedCredits: number;
    events: number;
    accepted: number;
    rejected: number;
    pending: number;
    withdrawn: number;
  };
  rankingSummary?: RankingSummary;
  data: any[];
};

function canonicalAcademicYear(value: string) {
  return value.replace(/^(\d{4})-(\d{2})$/, (_, start, end) =>
    String(Number(start) + 1).slice(-2) === end ? `${start}-${Number(start) + 1}` : `${start}-${end}`,
  );
}

/** "2025-2026" → "2025-26", the way the rest of the app writes years. */
function shortYear(value: string) {
  return value.replace(/^(\d{4})-\d{2}(\d{2})$/, "$1-$2");
}

/** Filename from the server's Content-Disposition header, if it sent one. */
function downloadName(response: Response, fallback: string) {
  const match = /filename="?([^";]+)"?/i.exec(response.headers.get("Content-Disposition") || "");
  return match?.[1] || fallback;
}

export default function DynamicReportsPage() {
  const { toast } = useToast();
  const { showAlert } = useAlert();
  const { settings } = useApplicationSettings();
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [view, setView] = useState<"transactions" | "ranking">("transactions");
  const [sortBy, setSortBy] = useState<"total" | "positive" | "negative" | "count">("total");
  const [order, setOrder] = useState<"desc" | "asc">("desc");

  const [institutionId, setInstitutionId] = useState("all");
  const [collegeName, setCollegeName] = useState("all");
  const [departmentName, setDepartmentName] = useState("all");
  const [facultyId, setFacultyId] = useState("");
  // Empty = all academic years.
  const [academicYears, setAcademicYears] = useState<string[]>([]);
  const academicYear = academicYears.length ? academicYears.join(",") : "all";
  const yearLabel = academicYears.length ? academicYears.map(shortYear).join(", ") : "All academic years";
  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [rankingTop, setRankingTop] = useState("all");
  const [minActivities, setMinActivities] = useState("");
  const [includeZero, setIncludeZero] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("excel");
  const [exportYears, setExportYears] = useState<"filters" | "all">("filters");
  const [exportSections, setExportSections] = useState<ExportSection[]>(EXPORT_SECTIONS.map((section) => section.id));
  const [isYearsLoading, setIsYearsLoading] = useState(true);
  const [creditType, setCreditType] = useState<"all" | "positive" | "negative">("all");
  const [status, setStatus] = useState<"all" | "approved" | "pending" | "rejected" | "appealed" | "deleted">("all");
  const [appealStatus, setAppealStatus] = useState<
    "all" | "any" | "none" | "pending" | "accepted" | "rejected" | "withdrawn"
  >("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const [previewPage, setPreviewPage] = useState(1);
  const [negativePage, setNegativePage] = useState(1);
  const [appealPage, setAppealPage] = useState(1);
  const previewLimit = 15;

  const [facultyQuery, setFacultyQuery] = useState("");
  const [facultySuggestions, setFacultySuggestions] = useState<Faculty[]>([]);
  const [showFacultySuggestions, setShowFacultySuggestions] = useState(false);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const suggestionRef = useRef<HTMLDivElement>(null);

  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [observedColleges, setObservedColleges] = useState<Record<string, string[]>>({});

  const level = facultyId
    ? "faculty"
    : departmentName !== "all"
      ? "department"
      : collegeName !== "all"
        ? "college"
        : institutionId !== "all"
          ? "institution"
          : "overall";

  const institutions = useMemo(
    () => settings?.institutions || [{ id: "egsp", name: "E.G.S. Pillay Group of Institutions" }],
    [settings],
  );
  const organizationColleges = useMemo(() => {
    const configured =
      settings?.colleges ||
      Object.entries(colleges).map(([name, groups]) => ({
        id: name,
        name,
        institutionId: "egsp",
        departments: [...new Set(Object.values(groups).flat())].map((department) => ({
          id: department,
          name: department,
        })),
      }));
    const names = new Set(configured.map((college) => college.name));
    const historical = Object.entries(observedColleges)
      .filter(([name]) => !names.has(name))
      .map(([name, departments]) => ({
        id: `historical-${name}`,
        name,
        institutionId: "historical",
        departments: departments.map((department) => ({ id: department, name: department })),
      }));
    return [...configured, ...historical];
  }, [settings, observedColleges]);
  const visibleColleges = useMemo(
    () => organizationColleges.filter((college) => institutionId === "all" || college.institutionId === institutionId),
    [organizationColleges, institutionId],
  );
  const visibleDepartments = useMemo(
    () =>
      [
        ...new Set(
          visibleColleges
            .filter((college) => collegeName === "all" || college.name === collegeName)
            .flatMap((college) => college.departments.map((department) => department.name)),
        ),
      ].sort(),
    [visibleColleges, collegeName],
  );
  const scopeLabel = [
    institutionId === "all"
      ? "All institutions"
      : institutions.find((item) => item.id === institutionId)?.name || institutionId,
    collegeName !== "all" ? collegeName : "",
    departmentName !== "all" ? departmentName : "",
    facultyId ? facultyQuery : "",
  ]
    .filter(Boolean)
    .join(" / ");

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;

  useEffect(() => {
    if (!token) {
      setIsYearsLoading(false);
      return;
    }
    fetch(`${API_BASE_URL}/analytics/academic-years`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        const years = Object.keys(result?.byYear || {})
          .filter((year) => year !== "Unknown" && year !== "Unspecified")
          .map(canonicalAcademicYear);
        setAvailableYears((previous) => [...new Set([...previous, ...years])].sort().reverse());
      })
      .catch(() => {})
      .finally(() => setIsYearsLoading(false));
  }, [token]);

  useEffect(() => {
    if (!token || facultyQuery.trim().length < 2 || facultyId) {
      setFacultySuggestions([]);
      setIsUsersLoading(false);
      return;
    }
    const controller = new AbortController();
    setFacultySuggestions([]);
    setIsUsersLoading(true);
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({ q: facultyQuery.trim(), role: "faculty", limit: "10" });
      if (institutionId !== "all") params.set("institutionId", institutionId);
      if (collegeName !== "all") params.set("college", collegeName);
      if (departmentName !== "all") params.set("department", departmentName);
      try {
        const response = await fetch(`${API_BASE_URL}/users?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const result = await response.json();
        if (response.ok) setFacultySuggestions(result.items || []);
      } catch (error) {
        if (!controller.signal.aborted) console.error("Faculty search failed", error);
      } finally {
        if (!controller.signal.aborted) setIsUsersLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [token, facultyQuery, facultyId, institutionId, collegeName, departmentName]);

  const reportParams = useCallback(
    () =>
      new URLSearchParams({
        view,
        level,
        ...(view === "ranking" && { sortBy, order }),
        ...(institutionId !== "all" && { institutionId }),
        ...(collegeName !== "all" && { college: collegeName }),
        ...(departmentName !== "all" && { department: departmentName }),
        ...(facultyId && { facultyId }),
        ...(academicYear !== "all" && { academicYear }),
        ...(creditType !== "all" && { type: creditType }),
        ...(status !== "all" && { status }),
        ...(appealStatus !== "all" && { appealStatus }),
        ...(startDate && { startDate }),
        ...(endDate && { endDate }),
        ...(view === "ranking" && rankingTop !== "all" && { top: rankingTop }),
        ...(view === "ranking" && Number(minActivities) > 0 && { minActivities: String(Number(minActivities)) }),
        ...(view === "ranking" && includeZero && { includeZero: "true" }),
      }),
    [
      rankingTop,
      minActivities,
      includeZero,
      view,
      level,
      sortBy,
      order,
      institutionId,
      collegeName,
      departmentName,
      facultyId,
      academicYear,
      creditType,
      status,
      appealStatus,
      startDate,
      endDate,
    ],
  );

  const fetchReportPreview = useCallback(
    async (signal: AbortSignal) => {
      if (!token) return;
      if (invalidDateRange) {
        setReportData(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      const params = reportParams();

      try {
        const response = await fetch(`${API_BASE_URL}/reports?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        });
        const data = await response.json();
        if (signal.aborted) return;
        if (data.success) {
          setReportData(data);
          if (view === "transactions" && institutionId === "all" && collegeName === "all") {
            setObservedColleges((previous) => {
              const next = { ...previous };
              for (const credit of data.data || []) {
                const college = credit.facultySnapshot?.college;
                const department = credit.facultySnapshot?.department;
                if (!college) continue;
                next[college] = [...new Set([...(next[college] || []), ...(department ? [department] : [])])];
              }
              return next;
            });
          }
          if (academicYear === "all") {
            const years = (data.yearBreakdown || data.data || [])
              .map((row: { academicYear?: string }) => row.academicYear)
              .filter(
                (year: string | undefined): year is string =>
                  Boolean(year) && year !== "Unspecified" && year !== "Unknown",
              )
              .map(canonicalAcademicYear);
            setAvailableYears((previous) => [...new Set([...previous, ...years])].sort().reverse());
          }
          setPreviewPage(1);
          setNegativePage(1);
          setAppealPage(1);
        } else {
          if (response.status === 404) {
            setReportData({ success: true, count: 0, data: [] });
          } else {
            throw new Error(data.message || "Failed to fetch report preview");
          }
        }
      } catch (error: any) {
        // A newer filter change cancelled this request; its result must not replace the newer one.
        if (signal.aborted) return;
        showAlert("Report Error", error.message);
        setReportData(null);
      } finally {
        if (!signal.aborted) setIsLoading(false);
      }
    },
    [reportParams, academicYear, view, institutionId, collegeName, token, invalidDateRange, showAlert],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchReportPreview(controller.signal);
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchReportPreview]);

  const computedSummary = useMemo((): ReportSummary | null => {
    if (view !== "transactions" || !reportData?.data || !Array.isArray(reportData.data)) return null;

    const data = reportData.data;
    // Deleted records are listed in the report but never add to points.
    const counted = data.filter((item) => item.status !== "deleted");

    const totalPoints = R.sum(R.map((item) => Number(item.effectivePoints) || 0, counted));
    const count = data.length;

    const statusGroups = R.groupBy((item: any) => item.status || "unknown", data);
    const byStatus = Object.entries(statusGroups).map(([status, items]) => ({ status, count: items!.length }));

    const positivePoints = R.pipe(
      R.filter((item: any) => item.type === "positive"),
      R.map((item: any) => Math.max(Number(item.effectivePoints) || 0, 0)),
      R.sum,
    )(counted);

    const negativePoints = R.pipe(
      R.filter((item: any) => item.type === "negative"),
      R.map((item: any) => Math.abs(Math.min(Number(item.effectivePoints) || 0, 0))),
      R.sum,
    )(counted);

    return {
      totalPoints,
      count,
      avgPoints: counted.length > 0 ? totalPoints / counted.length : 0,
      byStatus,
      byType: [
        { type: "positive", points: positivePoints },
        { type: "negative", points: negativePoints },
      ],
    };
  }, [reportData, view]);

  const exportableSections = EXPORT_SECTIONS.filter((section) =>
    view === "ranking" ? !section.transactions : !section.ranking,
  );

  /**
   * Exports exactly what the filters select. `allYears` keeps every other filter
   * but widens the academic year to all recorded years.
   */
  const handleDownload = async (format: ExportFormat, { allYears = false } = {}) => {
    if (invalidDateRange || isExporting) return;
    if (!allYears && (!reportData?.count || isLoading)) return;
    setIsExporting(true);
    const params = reportParams();
    if (allYears) params.delete("academicYear");
    const sections = exportSections.filter((id) => exportableSections.some((section) => section.id === id));
    if (sections.length < exportableSections.length) params.set("sections", sections.join(",") || "none");
    params.set("format", format);
    // The login token is sent in the Authorization header, never in the URL
    // (URLs end up in browser history and server logs).
    const previewTab = format === "html" ? window.open("", "_blank") : null;
    toast({
      title: "Report Generation",
      description: `Your ${format.toUpperCase()} ${view === "ranking" ? "faculty ranking" : "report"} for ${
        allYears ? "all academic years" : yearLabel
      } is being prepared.`,
    });
    try {
      const res = await fetch(`${API_BASE_URL}/reports/download?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Report could not be generated (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (previewTab) {
        previewTab.location.href = url;
      } else {
        const link = document.createElement("a");
        link.href = url;
        const years = allYears || !academicYears.length ? "All_Years" : academicYears.map(shortYear).join("_");
        link.download = downloadName(
          res,
          `FCS_${view === "ranking" ? "Ranking" : "Report"}_${level}_${years}_${Date.now()}.${format === "excel" ? "xlsx" : "pdf"}`,
        );
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setExportOpen(false);
    } catch (e: any) {
      previewTab?.close();
      showAlert("Download Failed", e.message);
    } finally {
      setIsExporting(false);
    }
  };

  const generateShareLink = async () => {
    if (!reportData?.count || isLoading || invalidDateRange) return;
    setIsSharing(true);
    const params = reportParams();
    params.set("format", "pdf");
    params.set("share", "true");

    try {
      const res = await fetch(`${API_BASE_URL}/reports/download?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success && data.shareLink) {
        await navigator.clipboard.writeText(data.shareLink);
        toast({
          title: "Link Copied!",
          description: `Read-only report link copied. It expires in ${Math.round((data.expiresInHours || 168) / 24)} days.`,
        });
      } else {
        throw new Error("Could not generate link");
      }
    } catch (e: any) {
      showAlert("Share Failed", e.message);
    } finally {
      setIsSharing(false);
    }
  };

  const showOverallReport = () => {
    setView("transactions");
    setInstitutionId("all");
    setCollegeName("all");
    setDepartmentName("all");
    setFacultyId("");
    setFacultyQuery("");
    setAcademicYears([]);
    setCreditType("all");
    setStatus("all");
    setAppealStatus("all");
    setStartDate("");
    setEndDate("");
    setRankingTop("all");
    setMinActivities("");
    setIncludeZero(false);
    setPreviewPage(1);
  };

  const getStatusColor = (s: string) => {
    switch (s) {
      case "approved":
        return "hsl(var(--success))";
      case "pending":
        return "hsl(var(--warning))";
      case "rejected":
        return "hsl(var(--danger))";
      case "appealed":
        return "hsl(var(--primary))";
      default:
        return "hsl(var(--muted-foreground))";
    }
  };

  const handleSortRanking = (field: "total" | "positive" | "negative" | "count") => {
    if (sortBy === field) {
      setOrder(order === "desc" ? "asc" : "desc");
    } else {
      setSortBy(field);
      setOrder("desc");
    }
  };

  const renderRankingView = () => {
    if (!reportData || !Array.isArray(reportData.data)) return null;

    const data: RankingItem[] = reportData.data;
    const summary = reportData.rankingSummary;
    const totalRecords = data.length;
    const totalPages = Math.ceil(totalRecords / previewLimit);
    const paginatedData = data.slice((previewPage - 1) * previewLimit, previewPage * previewLimit);

    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ["Ranked faculty", summary.faculty, `${summary.withoutCredits} without a score`],
              ["Average net score", summary.average, `Highest ${summary.highest} · Lowest ${summary.lowest}`],
              ["Awaiting approval", summary.pendingPositive, "Positive points not yet counted"],
              ["Under appeal", summary.pendingAppeals, "Deductions still counted until decided"],
            ].map(([label, value, hint]) => (
              <Card key={label} className="shadow-none border-border">
                <CardHeader className="pb-3">
                  <CardDescription className="text-caption font-bold">{label}</CardDescription>
                  <CardTitle className="text-2xl font-bold tabular-nums">{Number(value).toLocaleString()}</CardTitle>
                  <p className="text-xs text-muted-foreground">{hint}</p>
                </CardHeader>
              </Card>
            ))}
          </div>
        )}
        <Card className="shadow-none border-border ">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b bg-muted/30">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Trophy className="h-4 w-4 text-primary" />
                Faculty Rankings
              </CardTitle>
              <CardDescription className="text-xs">
                Net score = approved positive points − effective deductions. Ties share a rank.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 "
                disabled={previewPage === 1}
                onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-caption font-bold px-2 tabular-nums">
                Page {previewPage} of {totalPages || 1}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 "
                disabled={previewPage >= totalPages}
                onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted border-b">
                  <tr className="text-left">
                    <th className="p-4 text-caption font-bold text-muted-foreground text-center">Rank</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">Faculty Associate</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">College / Department</th>
                    <th
                      className="p-4 text-caption font-bold text-muted-foreground text-right cursor-pointer hover:bg-border transition-colors"
                      onClick={() => handleSortRanking("positive")}
                    >
                      <div className="flex items-center justify-end gap-1">
                        Positive (+){" "}
                        {sortBy === "positive" &&
                          (order === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                      </div>
                    </th>
                    <th
                      className="p-4 text-caption font-bold text-muted-foreground text-right cursor-pointer hover:bg-border transition-colors"
                      onClick={() => handleSortRanking("negative")}
                    >
                      <div className="flex items-center justify-end gap-1">
                        Negative (-){" "}
                        {sortBy === "negative" &&
                          (order === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                      </div>
                    </th>
                    <th
                      className="p-4 text-caption font-bold text-muted-foreground text-right cursor-pointer hover:bg-border transition-colors"
                      onClick={() => handleSortRanking("total")}
                    >
                      <div className="flex items-center justify-end gap-1 text-primary">
                        Net Total{" "}
                        {sortBy === "total" &&
                          (order === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                      </div>
                    </th>
                    <th
                      className="p-4 text-caption font-bold text-muted-foreground text-center cursor-pointer hover:bg-border transition-colors"
                      onClick={() => handleSortRanking("count")}
                    >
                      <div className="flex items-center justify-center gap-1">
                        Scoring activities{" "}
                        {sortBy === "count" &&
                          (order === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                      </div>
                    </th>
                    <th className="p-4 text-caption font-bold text-muted-foreground text-right">Awaiting approval</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground text-right">Under appeal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedData.map((row) => (
                    <tr key={row.faculty} className="hover:bg-muted/50 transition-colors">
                      <td className="p-4 text-center font-bold tabular-nums">{row.rank}</td>
                      <td className="p-4">
                        <div className="font-bold text-foreground">{row.name}</div>
                        <div className="text-caption text-muted-foreground font-mono uppercase">{row.facultyID}</div>
                      </td>
                      <td className="p-4 text-body text-foreground-2">
                        {row.college}
                        <span className="block text-caption text-muted-foreground">{row.department}</span>
                      </td>
                      <td className="p-4 text-right font-bold text-success-text tabular-nums">
                        +{(row.positive ?? 0).toLocaleString()}
                      </td>
                      <td className="p-4 text-right font-bold text-danger-text tabular-nums">
                        -{Math.abs(row.negative ?? 0).toLocaleString()}
                      </td>
                      <td className="p-4 text-right">
                        <Badge
                          className={cn(
                            "font-bold tabular-nums min-w-[40px] justify-center",
                            (row.total ?? 0) >= 0
                              ? "bg-success-bg text-success-text border-success/40"
                              : "bg-danger-bg text-danger-text border-danger/40",
                          )}
                        >
                          {(row.total ?? 0).toLocaleString()}
                        </Badge>
                      </td>
                      <td className="p-4 text-center tabular-nums text-muted-foreground font-medium">
                        {(row.count ?? 0).toLocaleString()}
                        <span className="block text-caption">of {(row.records ?? 0).toLocaleString()} records</span>
                      </td>
                      <td className="p-4 text-right tabular-nums text-muted-foreground">
                        {(row.pendingPositive ?? 0).toLocaleString()}
                      </td>
                      <td className="p-4 text-right tabular-nums text-muted-foreground">
                        {(row.pendingAppeals ?? 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
          <CardFooter className="py-3 bg-muted/30 border-t">
            <p className="text-caption text-muted-foreground font-bold text-center w-full">
              {totalRecords.toLocaleString()} faculty ranked
              {rankingTop !== "all" ? ` · top ${rankingTop} ranks (tied faculty share a rank)` : ""}.
            </p>
          </CardFooter>
        </Card>
      </div>
    );
  };

  const renderTransactionsView = () => {
    if (!reportData || !computedSummary) return null;

    const { data } = reportData;
    const totalRecords = data?.length || 0;
    const totalPages = Math.ceil(totalRecords / previewLimit);
    const paginatedData = (data || []).slice((previewPage - 1) * previewLimit, previewPage * previewLimit);

    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="bg-primary/5 border-primary/10 shadow-none">
            <CardHeader className="pb-2">
              <CardDescription className="text-caption font-bold text-primary">
                Total Institution Points
              </CardDescription>
              <CardTitle className="text-2xl font-bold tabular-nums">
                {computedSummary?.totalPoints?.toLocaleString() || 0}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card className="shadow-none border-border">
            <CardHeader className="pb-2">
              <CardDescription className="text-caption font-bold">Recorded Activities</CardDescription>
              <CardTitle className="text-2xl font-bold tabular-nums">
                {computedSummary?.count?.toLocaleString() || 0}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card className="shadow-none border-border">
            <CardHeader className="pb-2">
              <CardDescription className="text-caption font-bold">Avg Effective Points</CardDescription>
              <CardTitle className="text-2xl font-bold tabular-nums">
                {(computedSummary?.avgPoints || 0).toFixed(1)}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="shadow-none border-border">
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <PieChartIcon className="h-4 w-4 text-primary" />
                Credit State Distribution
              </CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={computedSummary?.byStatus || []}
                    dataKey="count"
                    nameKey="status"
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    stroke="none"
                  >
                    {(computedSummary?.byStatus || []).map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={getStatusColor(entry.status)} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Legend
                    verticalAlign="bottom"
                    height={36}
                    wrapperStyle={{ fontSize: "11px", textTransform: "", fontWeight: "bold" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="shadow-none border-border">
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                Performance Impact by Type
              </CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={computedSummary?.byType || []}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="type"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => v.toUpperCase()}
                  />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: "hsl(var(--muted))" }} contentStyle={{ borderRadius: "0" }} />
                  <Bar dataKey="points" radius={0}>
                    {(computedSummary?.byType || []).map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.type === "positive" ? "hsl(var(--success))" : "hsl(var(--danger))"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <Card className="shadow-none border-border">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b bg-muted/30">
            <div>
              <CardTitle className="text-base font-semibold">Transactional Audit Preview</CardTitle>
              <CardDescription className="text-xs">Individual credit transaction history.</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 "
                disabled={previewPage === 1}
                onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-caption font-bold px-2 tabular-nums">
                Page {previewPage} of {totalPages || 1}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 "
                disabled={previewPage >= totalPages}
                onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted border-b">
                  <tr className="text-left">
                    <th className="p-4 text-caption font-bold text-muted-foreground">Date</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">Academic year</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">Faculty Associate</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">Institutional Activity</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">Type</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground">Status</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground text-right">Recorded</th>
                    <th className="p-4 text-caption font-bold text-muted-foreground text-right">Effective</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(paginatedData || []).map((row, i) => (
                    <tr key={i} className="hover:bg-muted/50 transition-colors">
                      <td className="p-4 whitespace-nowrap text-foreground-2 tabular-nums text-caption">
                        {row.createdAt ? format(parseISO(row.createdAt), "dd MMM yyyy") : "N/A"}
                      </td>
                      <td className="p-4 whitespace-nowrap text-caption text-foreground-2">
                        {row.academicYear || "Unspecified"}
                      </td>
                      <td className="p-4">
                        <div className="font-bold text-foreground">{row.facultySnapshot?.name || "Unknown"}</div>
                        <div className="text-caption text-muted-foreground font-mono uppercase">
                          {row.facultySnapshot?.facultyID || row.faculty || "N/A"}
                        </div>
                      </td>
                      <td className="p-4">
                        <p className="max-w-[250px] truncate text-body font-medium text-foreground" title={row.title}>
                          {row.title}
                        </p>
                      </td>
                      <td className="p-4">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-caption font-bold",
                            row.type === "positive"
                              ? "text-success-text border-success/40 bg-success-bg"
                              : "text-danger-text border-danger/40 bg-danger-bg",
                          )}
                        >
                          {row.type}
                        </Badge>
                      </td>
                      <td className="p-4 capitalize">
                        <div className="flex items-center gap-2 text-caption font-medium">
                          <div
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: getStatusColor(row.status) }}
                          />
                          {row.status}
                        </div>
                      </td>
                      <td
                        className={cn(
                          "p-4 text-right font-bold tabular-nums",
                          row.type === "positive" ? "text-success-text" : "text-danger-text",
                        )}
                      >
                        {row.type === "positive"
                          ? `+${(row.points ?? 0).toLocaleString()}`
                          : (row.points ?? 0).toLocaleString()}
                      </td>
                      <td className="p-4 text-right font-bold tabular-nums" title={row.impactReason || ""}>
                        {(row.effectivePoints ?? 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
          <CardFooter className="py-3 border-t bg-muted/30">
            <p className="text-caption text-muted-foreground font-bold text-center w-full">
              Showing {((previewPage - 1) * previewLimit + 1).toLocaleString()} to{" "}
              {Math.min(previewPage * previewLimit, totalRecords).toLocaleString()} of {totalRecords.toLocaleString()}{" "}
              records.
            </p>
          </CardFooter>
        </Card>
      </div>
    );
  };

  const renderNegativeAndAppeals = () => {
    if (!reportData?.negativeCredits?.length && !reportData?.appealHistory?.length) return null;
    const negatives = reportData.negativeCredits || [];
    const appeals = reportData.appealHistory || [];
    const pageSize = 12;
    const negativePages = Math.max(1, Math.ceil(negatives.length / pageSize));
    const appealPages = Math.max(1, Math.ceil(appeals.length / pageSize));
    const summary = reportData.appealSummary;
    return (
      <div className="space-y-6">
        {summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardDescription>Negative records</CardDescription>
                <CardTitle>{summary.negativeRecords.toLocaleString()}</CardTitle>
              </CardHeader>
            </Card>
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardDescription>Recorded deductions</CardDescription>
                <CardTitle>{summary.recordedDeduction.toLocaleString()}</CardTitle>
              </CardHeader>
            </Card>
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardDescription>Effective deductions</CardDescription>
                <CardTitle>{summary.effectiveDeduction.toLocaleString()}</CardTitle>
              </CardHeader>
            </Card>
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardDescription>Accepted appeals</CardDescription>
                <CardTitle>{summary.accepted.toLocaleString()}</CardTitle>
              </CardHeader>
            </Card>
          </div>
        )}
        {negatives.length > 0 && (
          <Card className="shadow-none border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Negative credits · Highest to lowest</CardTitle>
                <CardDescription>
                  Sorted by recorded deduction. Accepted appeals show zero effective deduction.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Button
                  variant="outline"
                  size="icon"
                  disabled={negativePage <= 1}
                  onClick={() => setNegativePage((page) => page - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span>
                  {negativePage}/{negativePages}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  disabled={negativePage >= negativePages}
                  onClick={() => setNegativePage((page) => page + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[1120px] text-sm">
                <thead className="bg-muted">
                  <tr className="text-left">
                    <th className="p-3">Faculty / college</th>
                    <th className="p-3">Year / created</th>
                    <th className="p-3">Credit</th>
                    <th className="p-3 text-right">Recorded</th>
                    <th className="p-3 text-right">Effective</th>
                    <th className="p-3">Appeal</th>
                    <th className="p-3">Reason / decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {negatives.slice((negativePage - 1) * pageSize, negativePage * pageSize).map((credit) => (
                    <tr key={credit._id}>
                      <td className="p-3 font-medium">
                        {credit.facultySnapshot?.name || "Unknown"}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {credit.facultySnapshot?.college || "Unspecified"} /{" "}
                          {credit.facultySnapshot?.department || "Unspecified"}
                        </span>
                      </td>
                      <td className="p-3">
                        {credit.academicYear || "Unspecified"}
                        <span className="block text-xs text-muted-foreground">
                          {credit.createdAt?.slice(0, 10) || ""}
                        </span>
                      </td>
                      <td className="p-3">{credit.title}</td>
                      <td className="p-3 text-right tabular-nums font-semibold">
                        {credit.originalDeduction.toLocaleString()}
                      </td>
                      <td className="p-3 text-right tabular-nums font-semibold">
                        {credit.effectiveDeduction.toLocaleString()}
                      </td>
                      <td className="p-3 capitalize">
                        {credit.appeal?.status || "None"}
                        <span className="block text-xs text-muted-foreground">{credit.status}</span>
                      </td>
                      <td className="p-3 max-w-[300px] break-words">
                        {credit.appeal?.reason || ""}
                        {credit.appeal?.notes && (
                          <span className="block text-xs text-muted-foreground">Decision: {credit.appeal.notes}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
        {appeals.length > 0 && (
          <Card className="shadow-none border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Appeal and decision history</CardTitle>
                <CardDescription>Current appeals and earlier decisions, including accepted appeals.</CardDescription>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Button
                  variant="outline"
                  size="icon"
                  disabled={appealPage <= 1}
                  onClick={() => setAppealPage((page) => page - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span>
                  {appealPage}/{appealPages}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  disabled={appealPage >= appealPages}
                  onClick={() => setAppealPage((page) => page + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[1050px] text-sm">
                <thead className="bg-muted">
                  <tr className="text-left">
                    <th className="p-3">Faculty / year</th>
                    <th className="p-3">Credit</th>
                    <th className="p-3">Entry</th>
                    <th className="p-3">Decision</th>
                    <th className="p-3">Appeal reason</th>
                    <th className="p-3">Decision notes</th>
                    <th className="p-3">Filed / decided</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {appeals.slice((appealPage - 1) * pageSize, appealPage * pageSize).map((appeal) => (
                    <tr key={`${appeal.creditId}-${appeal.source}-${appeal.sequence}`}>
                      <td className="p-3 font-medium">
                        {appeal.facultyName}
                        <span className="block text-xs font-normal text-muted-foreground">{appeal.academicYear}</span>
                      </td>
                      <td className="p-3">{appeal.creditTitle}</td>
                      <td className="p-3">
                        {appeal.source} #{appeal.sequence}
                      </td>
                      <td className="p-3 capitalize">
                        <Badge variant="outline">{appeal.status}</Badge>
                      </td>
                      <td className="p-3 max-w-[220px] break-words">{appeal.reason}</td>
                      <td className="p-3 max-w-[220px] break-words">
                        {appeal.decisionNotes || "—"}
                        <span className="block text-xs text-muted-foreground">{appeal.reviewedBy}</span>
                      </td>
                      <td className="p-3 text-xs">
                        {appeal.filedAt?.slice(0, 10) || ""}
                        <span className="block text-muted-foreground">{appeal.decidedAt?.slice(0, 10) || ""}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </div>
    );
  };

  const renderPreview = () => {
    if (invalidDateRange)
      return (
        <div className="rounded-lg border border-danger/30 bg-danger-bg p-6 text-sm text-danger-text">
          The start date must be on or before the end date.
        </div>
      );
    if (isLoading) {
      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Skeleton className="h-24 w-full " />
            <Skeleton className="h-24 w-full " />
            <Skeleton className="h-24 w-full " />
          </div>
          <Skeleton className="h-80 w-full " />
        </div>
      );
    }

    if (!reportData || !reportData.data || (Array.isArray(reportData.data) && reportData.data.length === 0)) {
      return (
        <div className="flex flex-col items-center justify-center py-20 text-center border border-dashed border-border bg-muted/20 ">
          <div className="p-4 bg-background border rounded-full shadow-sm mb-4">
            <History className="h-10 w-10 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-bold">No records matched your audit criteria</h3>
          <p className="text-sm text-muted-foreground max-w-xs mx-auto mt-1">
            Try adjusting your filters, selecting a different academic year, or broadening the audit range.
          </p>
        </div>
      );
    }

    return view === "ranking" ? renderRankingView() : renderTransactionsView();
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (suggestionRef.current && !suggestionRef.current.contains(event.target as Node)) {
        setShowFacultySuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b pb-6 border-sidebar-border">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Institutional Auditing</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Generate high-fidelity performance reports and aggregations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="font-semibold h-10" onClick={showOverallReport}>
            <LayoutDashboard className="h-4 w-4 mr-2" /> Overall Report
          </Button>
          <Button
            variant="outline"
            className="font-semibold h-10 px-6"
            onClick={generateShareLink}
            disabled={!reportData?.count || isLoading || invalidDateRange || isSharing}
          >
            {isSharing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Share2 className="h-4 w-4 mr-2" />}
            Share Report
          </Button>
          <Button
            className="font-semibold h-10 px-6"
            onClick={() => setExportOpen(true)}
            disabled={invalidDateRange || isExporting}
          >
            {isExporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileDown className="h-4 w-4 mr-2" />}
            {isExporting ? "Preparing..." : "Export"}
          </Button>
        </div>
      </header>

      <Dialog open={exportOpen} onOpenChange={(open) => !isExporting && setExportOpen(open)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Export {view === "ranking" ? "faculty ranking" : "credit report"}</DialogTitle>
            <DialogDescription>
              The file uses the filters you chose on this page. Pick the years, format and what to include.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
              <p>
                <span className="font-semibold">Scope:</span> {scopeLabel}
              </p>
              <p>
                <span className="font-semibold">Filters:</span>{" "}
                {[
                  creditType !== "all" && `Type ${creditType}`,
                  status !== "all" && `Status ${status}`,
                  appealStatus !== "all" && `Appeal ${appealStatus}`,
                  (startDate || endDate) && `Dates ${startDate || "earliest"} to ${endDate || "latest"}`,
                  view === "ranking" && rankingTop !== "all" && `Top ${rankingTop}`,
                  view === "ranking" && Number(minActivities) > 0 && `Min ${minActivities} scoring activities`,
                  view === "ranking" && includeZero && "Includes faculty with no credits",
                ]
                  .filter(Boolean)
                  .join(" · ") || "None"}
              </p>
            </div>

            <div className="space-y-2">
              <Label className="font-semibold">Academic years</Label>
              <RadioGroup value={exportYears} onValueChange={(value) => setExportYears(value as typeof exportYears)}>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="filters" id="export-years-filters" />
                  <Label htmlFor="export-years-filters" className="font-normal">
                    Selected years: {yearLabel}
                    {reportData?.count !== undefined && !isLoading && (
                      <span className="text-muted-foreground"> ({reportData.count.toLocaleString()} rows)</span>
                    )}
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="all" id="export-years-all" />
                  <Label htmlFor="export-years-all" className="font-normal">
                    All academic years (keeps the other filters)
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label className="font-semibold">Format</Label>
              <RadioGroup
                value={exportFormat}
                onValueChange={(value) => setExportFormat(value as ExportFormat)}
                className="grid grid-cols-3 gap-2"
              >
                {(
                  [
                    ["excel", "Excel"],
                    ["pdf", "PDF"],
                    ["html", "Web page"],
                  ] as const
                ).map(([value, label]) => (
                  <div key={value} className="flex items-center gap-2 rounded-md border p-2">
                    <RadioGroupItem value={value} id={`export-format-${value}`} />
                    <Label htmlFor={`export-format-${value}`} className="font-normal">
                      {label}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label className="font-semibold">Include</Label>
              <p className="text-xs text-muted-foreground">
                The summary and the {view === "ranking" ? "ranking table" : "verification page"} are always included.
              </p>
              {exportableSections.map((section) => (
                <div key={section.id} className="flex items-start gap-2">
                  <Checkbox
                    id={`export-section-${section.id}`}
                    checked={exportSections.includes(section.id)}
                    onCheckedChange={(checked) =>
                      setExportSections((previous) =>
                        checked ? [...new Set([...previous, section.id])] : previous.filter((id) => id !== section.id),
                      )
                    }
                  />
                  <Label htmlFor={`export-section-${section.id}`} className="font-normal leading-tight">
                    {section.label}
                    <span className="block text-xs text-muted-foreground">{section.hint}</span>
                  </Label>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportOpen(false)} disabled={isExporting}>
              Cancel
            </Button>
            <Button
              onClick={() => handleDownload(exportFormat, { allYears: exportYears === "all" })}
              disabled={isExporting || (exportYears === "filters" && (!reportData?.count || isLoading))}
            >
              {isExporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileDown className="h-4 w-4 mr-2" />}
              Download
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <aside className="lg:col-span-1 space-y-6">
          <Card className="shadow-none border-border">
            <CardHeader className="pb-4 bg-muted/50 border-b">
              <CardTitle className="text-caption font-bold flex items-center gap-2">
                <Filter className="h-4 w-4 text-primary" />
                Audit Configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">View Mode</label>
                <Select
                  value={view}
                  onValueChange={(v: any) => {
                    setView(v);
                    setPreviewPage(1);
                  }}
                >
                  <SelectTrigger className="bg-muted border-none focus:ring-1 focus:ring-primary h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="transactions">
                      <History className="h-4 w-4 mr-2 inline" /> Transaction Log
                    </SelectItem>
                    <SelectItem value="ranking">
                      <Trophy className="h-4 w-4 mr-2 inline" /> Faculty Ranking
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Separator className="bg-border" />

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Institution</label>
                <Select
                  value={institutionId}
                  onValueChange={(value) => {
                    setInstitutionId(value);
                    setCollegeName("all");
                    setDepartmentName("all");
                    setFacultyId("");
                    setFacultyQuery("");
                  }}
                >
                  <SelectTrigger
                    aria-label="Institution"
                    className="bg-muted border-none focus:ring-1 focus:ring-primary h-11"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="all">All institutions</SelectItem>
                    {institutions.map((institution) => (
                      <SelectItem key={institution.id} value={institution.id}>
                        {institution.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">College</label>
                <Select
                  value={collegeName}
                  onValueChange={(value) => {
                    setCollegeName(value);
                    setDepartmentName("all");
                    setFacultyId("");
                    setFacultyQuery("");
                  }}
                >
                  <SelectTrigger aria-label="College" className="bg-muted border-none h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-80 z-[200]">
                    <SelectItem value="all">All colleges</SelectItem>
                    {visibleColleges.map((college) => (
                      <SelectItem key={college.id} value={college.name}>
                        {college.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Department</label>
                <Select
                  value={departmentName}
                  onValueChange={(value) => {
                    setDepartmentName(value);
                    setFacultyId("");
                    setFacultyQuery("");
                  }}
                >
                  <SelectTrigger aria-label="Department" className="bg-muted border-none h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-80 z-[200]">
                    <SelectItem value="all">All departments</SelectItem>
                    {visibleDepartments.map((department) => (
                      <SelectItem key={department} value={department}>
                        {department}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 animate-in slide-in-from-top-2 relative" ref={suggestionRef}>
                <label className="text-caption font-bold text-muted-foreground">Faculty (optional)</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search name or ID..."
                    className="pl-9 bg-muted border-none h-11 focus:ring-1 focus:ring-primary"
                    value={facultyQuery}
                    onChange={(e) => {
                      setFacultyQuery(e.target.value);
                      setFacultyId("");
                      setShowFacultySuggestions(true);
                    }}
                    onFocus={() => setShowFacultySuggestions(true)}
                  />
                  {facultyQuery && (
                    <button
                      onClick={() => {
                        setFacultyQuery("");
                        setFacultyId("");
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-border "
                    >
                      <X className="h-3 w-3 text-muted-foreground" />
                    </button>
                  )}
                  {isUsersLoading && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  )}
                </div>
                {showFacultySuggestions && facultyQuery.length >= 2 && (
                  <div className="absolute z-[250] w-full mt-1 bg-background border border-border shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 ">
                    {facultySuggestions.length > 0 ? (
                      facultySuggestions.map((f) => (
                        <button
                          key={f._id}
                          type="button"
                          className="w-full text-left p-3 hover:bg-muted transition-colors border-b last:border-0"
                          onClick={() => {
                            setFacultyId(f._id);
                            setFacultyQuery(f.name);
                            setShowFacultySuggestions(false);
                          }}
                        >
                          <p className="text-sm font-bold text-foreground">{f.name}</p>
                          <p className="text-caption text-muted-foreground font-mono uppercase">
                            {f.facultyID || "N/A"} &middot; {f.department || "N/A"}
                          </p>
                        </button>
                      ))
                    ) : !isUsersLoading ? (
                      <div className="p-4 text-center text-caption text-muted-foreground italic font-medium">
                        No associates matched "{facultyQuery}"
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <Separator className="bg-border" />

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Academic Cycle</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-label="Academic years"
                      className="w-full justify-between bg-muted border-none h-11 font-normal"
                    >
                      <span className="truncate">
                        {academicYears.length ? `Academic Year ${yearLabel}` : "All academic years (overall)"}
                      </span>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="z-[200] w-64 p-2" align="start">
                    <button
                      type="button"
                      role="option"
                      aria-selected={!academicYears.length}
                      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted"
                      onClick={() => setAcademicYears([])}
                    >
                      <Checkbox checked={!academicYears.length} tabIndex={-1} aria-hidden="true" />
                      All academic years (overall)
                    </button>
                    <Separator className="my-1" />
                    {availableYears.map((year) => (
                      <button
                        key={year}
                        type="button"
                        role="option"
                        aria-selected={academicYears.includes(year)}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted"
                        onClick={() =>
                          setAcademicYears((previous) =>
                            (previous.includes(year) ? previous.filter((item) => item !== year) : [...previous, year])
                              .sort()
                              .reverse(),
                          )
                        }
                      >
                        <Checkbox checked={academicYears.includes(year)} tabIndex={-1} aria-hidden="true" />
                        Academic Year {shortYear(year)}
                      </button>
                    ))}
                    {isYearsLoading && (
                      <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading academic years...</p>
                    )}
                  </PopoverContent>
                </Popover>
                <p className="text-caption text-muted-foreground">
                  Pick one or more years, or leave all years. Use Overall Report above to clear every filter.
                </p>
              </div>

              {view === "ranking" && (
                <div className="space-y-4 rounded-md border border-primary/20 bg-primary/5 p-3">
                  <p className="text-caption font-bold text-primary flex items-center gap-2">
                    <Trophy className="h-4 w-4" /> Ranking options
                  </p>
                  <div className="space-y-2">
                    <label className="text-caption font-bold text-muted-foreground">Rank by</label>
                    <Select value={sortBy} onValueChange={(value) => setSortBy(value as typeof sortBy)}>
                      <SelectTrigger aria-label="Rank by" className="bg-background border-none h-10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="z-[200]">
                        <SelectItem value="total">Net score</SelectItem>
                        <SelectItem value="positive">Approved positive points</SelectItem>
                        <SelectItem value="negative">Deductions</SelectItem>
                        <SelectItem value="count">Scoring activities</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <label className="text-caption font-bold text-muted-foreground">Order</label>
                      <Select value={order} onValueChange={(value) => setOrder(value as typeof order)}>
                        <SelectTrigger aria-label="Order" className="bg-background border-none h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-[200]">
                          <SelectItem value="desc">Highest first</SelectItem>
                          <SelectItem value="asc">Lowest first</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-caption font-bold text-muted-foreground">Show</label>
                      <Select value={rankingTop} onValueChange={setRankingTop}>
                        <SelectTrigger aria-label="Show top ranks" className="bg-background border-none h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-[200]">
                          <SelectItem value="all">All ranks</SelectItem>
                          {["10", "25", "50", "100"].map((top) => (
                            <SelectItem key={top} value={top}>
                              Top {top}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="min-activities" className="text-caption font-bold text-muted-foreground">
                      Minimum scoring activities
                    </label>
                    <Input
                      id="min-activities"
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder="Any"
                      className="bg-background border-none h-10"
                      value={minActivities}
                      onChange={(e) => setMinActivities(e.target.value.replace(/[^\d]/g, ""))}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="include-zero" className="text-caption font-normal leading-tight">
                      Include faculty with no credits
                      <span className="block text-xs text-muted-foreground">Ranked at zero in the selected scope</span>
                    </Label>
                    <Switch
                      id="include-zero"
                      checked={includeZero}
                      onCheckedChange={setIncludeZero}
                      disabled={Number(minActivities) > 0}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 animate-in fade-in">
                <div className="space-y-2">
                  <label className="text-caption font-bold text-muted-foreground">Credit Type</label>
                  <Select value={creditType} onValueChange={(v: any) => setCreditType(v)}>
                    <SelectTrigger className="bg-muted border-none h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[200]">
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="positive">Positive (+)</SelectItem>
                      <SelectItem value="negative">Negative (-)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-caption font-bold text-muted-foreground">Status</label>
                  <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                    <SelectTrigger className="bg-muted border-none h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[200]">
                      <SelectItem value="all">All States</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                      <SelectItem value="appealed">Appealed</SelectItem>
                      <SelectItem value="deleted">Deleted</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Appeal status</label>
                <Select value={appealStatus} onValueChange={(value) => setAppealStatus(value as typeof appealStatus)}>
                  <SelectTrigger aria-label="Appeal status" className="bg-muted border-none h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="all">All appeals and credits</SelectItem>
                    <SelectItem value="any">Credits with an appeal</SelectItem>
                    <SelectItem value="accepted">Accepted appeals</SelectItem>
                    <SelectItem value="pending">Pending appeals</SelectItem>
                    <SelectItem value="rejected">Rejected appeals</SelectItem>
                    <SelectItem value="withdrawn">Withdrawn appeals</SelectItem>
                    <SelectItem value="none">Credits without an appeal</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Filter by the current appeal decision. The Excel export includes earlier decision history.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Date range</label>
                <div className="grid grid-cols-1 gap-2">
                  <label className="text-xs text-muted-foreground">From</label>
                  <Input
                    type="date"
                    aria-label="From date"
                    className="bg-muted border-none text-xs h-10"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                  <label className="text-xs text-muted-foreground">To</label>
                  <Input
                    type="date"
                    aria-label="To date"
                    className="bg-muted border-none text-xs h-10"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="pt-0 pb-6">
              <p className="text-caption font-bold text-muted-foreground text-center w-full">
                Real-time verification: reflecting live system state.
              </p>
            </CardFooter>
          </Card>
        </aside>

        <main className="lg:col-span-3 space-y-6">
          <div className="rounded-lg border border-primary/20 bg-primary/5 px-5 py-4">
            <p className="text-sm font-bold text-foreground">
              {view === "ranking"
                ? "Faculty ranking"
                : academicYears.length
                  ? "Academic year report"
                  : "Overall report"}
              {" · "}
              {yearLabel}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {scopeLabel}
              {startDate || endDate
                ? ` · Date range: ${startDate || "earliest"} to ${endDate || "latest"}`
                : " · Entire history"}
            </p>
          </div>
          {renderPreview()}
          {!isLoading && renderNegativeAndAppeals()}
          {!isLoading && reportData?.yearBreakdown?.length ? (
            <Card className="shadow-none border-border">
              <CardHeader>
                <CardTitle className="text-base">Academic year breakdown</CardTitle>
                <CardDescription>Activities and credit points included in this report.</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2">Academic year</th>
                      <th className="py-2 text-right">Activities</th>
                      <th className="py-2 text-right">Positive</th>
                      <th className="py-2 text-right">Negative</th>
                      <th className="py-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.yearBreakdown.map((year) => (
                      <tr key={year.academicYear} className="border-b last:border-0">
                        <td className="py-2 font-medium">{year.academicYear}</td>
                        <td className="py-2 text-right tabular-nums">{year.count.toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{year.positive.toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{year.negative.toLocaleString()}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{year.net.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ) : null}
          {!isLoading && reportData?.collegeBreakdown?.length ? (
            <Card className="shadow-none border-border">
              <CardHeader>
                <CardTitle className="text-base">College breakdown</CardTitle>
                <CardDescription>Compare included colleges across the selected years and filters.</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2">College</th>
                      <th className="py-2 text-right">Activities</th>
                      <th className="py-2 text-right">Positive</th>
                      <th className="py-2 text-right">Negative</th>
                      <th className="py-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.collegeBreakdown.map((college) => (
                      <tr key={college.college} className="border-b last:border-0">
                        <td className="py-2 font-medium">{college.college}</td>
                        <td className="py-2 text-right tabular-nums">{college.count.toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{college.positive.toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{college.negative.toLocaleString()}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">{college.net.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ) : null}
          {!isLoading && reportData?.departmentBreakdown?.length ? (
            <Card className="shadow-none border-border">
              <CardHeader>
                <CardTitle className="text-base">Department breakdown</CardTitle>
                <CardDescription>Department totals within each included college.</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2">College</th>
                      <th className="py-2">Department</th>
                      <th className="py-2 text-right">Activities</th>
                      <th className="py-2 text-right">Positive</th>
                      <th className="py-2 text-right">Negative</th>
                      <th className="py-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.departmentBreakdown.map((department) => (
                      <tr key={`${department.college}/${department.department}`} className="border-b last:border-0">
                        <td className="py-2 font-medium">{department.college}</td>
                        <td className="py-2">{department.department}</td>
                        <td className="py-2 text-right tabular-nums">{department.count.toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{department.positive.toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{department.negative.toLocaleString()}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">
                          {department.net.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ) : null}
        </main>
      </div>
    </div>
  );
}
