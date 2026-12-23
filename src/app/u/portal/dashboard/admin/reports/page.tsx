"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { chartTooltipStyle } from "@/lib/chart-theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectLabel,
} from "@/components/ui/select";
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
import {
  FileDown,
  Share2,
  Search,
  Filter,
  LayoutDashboard,
  Building2,
  User,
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
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import _ from "lodash";
import * as R from "ramda";

const API_BASE_URL = "/api/v1";

type Faculty = {
  _id: string;
  name: string;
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
  name: string;
  facultyID: string;
  department: string;
  positive: number;
  negative: number;
  total: number;
  count: number;
};

type ReportData = {
  success: boolean;
  count: number;
  summary?: ReportSummary;
  academicYear?: string;
  yearBreakdown?: { academicYear: string; count: number; positive: number; negative: number; net: number }[];
  data: any[];
};

export default function DynamicReportsPage() {
  const { toast } = useToast();
  const { showAlert } = useAlert();
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);

  const [view, setView] = useState<"transactions" | "ranking">("transactions");
  const [sortBy, setSortBy] = useState<"total" | "positive" | "negative" | "count">("total");
  const [order, setOrder] = useState<"desc" | "asc">("desc");

  const [level, setLevel] = useState<"college" | "department" | "faculty">("college");
  const [levelId, setLevelId] = useState("");
  const [academicYear, setAcademicYear] = useState("all");
  const [availableYears, setAvailableYears] = useState<string[]>([]);
  const [creditType, setCreditType] = useState<"all" | "positive" | "negative">("all");
  const [status, setStatus] = useState<"all" | "approved" | "pending" | "rejected">("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [previewPage, setPreviewPage] = useState(1);
  const previewLimit = 15;

  const [facultyQuery, setFacultyQuery] = useState("");
  const [allUsers, setAllUsers] = useState<Faculty[]>([]);
  const [showFacultySuggestions, setShowFacultySuggestions] = useState(false);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const suggestionRef = useRef<HTMLDivElement>(null);

  const [reportData, setReportData] = useState<ReportData | null>(null);

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE_URL}/application-settings`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        const years = result?.data?.academicYears?.map((year: { id: string }) => year.id).filter(Boolean) || [];
        setAvailableYears((previous) => [...new Set([...previous, ...years])].sort().reverse());
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    const fetchAllUsers = async () => {
      if (!token) return;
      setIsUsersLoading(true);
      try {
        const res = await fetch(`${API_BASE_URL}/users?limit=1000&sort=name`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (data.success) {
          setAllUsers(data.items || []);
        }
      } catch (e) {
        console.error("Failed to fetch users", e);
      } finally {
        setIsUsersLoading(false);
      }
    };
    fetchAllUsers();
  }, [token]);

  const filteredFacultySuggestions = useMemo(() => {
    if (!facultyQuery || facultyQuery.length < 2) return [];
    const term = facultyQuery.toLowerCase();

    return allUsers
      .filter((f: Faculty) => {
        const nameMatch = (f.name?.toLowerCase() || "").includes(term);
        const idMatch = (f.facultyID?.toLowerCase() || "").includes(term);
        const deptMatch = (f.department?.toLowerCase() || "").includes(term);
        return nameMatch || idMatch || deptMatch;
      })
      .slice(0, 10);
  }, [allUsers, facultyQuery]);

  const fetchReportPreview = useCallback(async () => {
    if (!token) return;

    setIsLoading(true);
    const params = new URLSearchParams({
      view,
      level,
      ...(view === "ranking" && { sortBy, order }),
      ...(levelId && { id: levelId }),
      ...(academicYear !== "all" && { academicYear }),
      ...(creditType !== "all" && { type: creditType }),
      ...(status !== "all" && { status }),
      ...(startDate && { startDate }),
      ...(endDate && { endDate }),
    });

    try {
      const response = await fetch(`${API_BASE_URL}/reports?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setReportData(data);
        if (academicYear === "all") {
          const years = (data.yearBreakdown || [])
            .map((row: { academicYear: string }) => row.academicYear)
            .filter((year: string) => year !== "Unspecified");
          setAvailableYears((previous) => [...new Set([...previous, ...years])].sort().reverse());
        }
        setPreviewPage(1);
      } else {
        if (response.status === 404) {
          setReportData({ success: true, count: 0, data: [] });
        } else {
          throw new Error(data.message || "Failed to fetch report preview");
        }
      }
    } catch (error: any) {
      showAlert("Report Error", error.message);
      setReportData(null);
    } finally {
      setIsLoading(false);
    }
  }, [view, sortBy, order, level, levelId, academicYear, creditType, status, startDate, endDate, token, showAlert]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchReportPreview();
    }, 500);
    return () => clearTimeout(timer);
  }, [fetchReportPreview]);

  const computedSummary = useMemo((): ReportSummary | null => {
    if (view !== "transactions" || !reportData?.data || !Array.isArray(reportData.data)) return null;

    const data = reportData.data;

    const totalPoints = R.sum(R.map((item) => Number(item.points) || 0, data));
    const count = data.length;

    const statusGroups = R.groupBy((item: any) => item.status || "unknown", data);
    const byStatus = Object.entries(statusGroups).map(([status, items]) => ({ status, count: items!.length }));

    const positivePoints = R.pipe(
      R.filter((item: any) => item.type === "positive"),
      R.map((item: any) => Number(item.points) || 0),
      R.sum,
    )(data);

    const negativePoints = R.pipe(
      R.filter((item: any) => item.type === "negative"),
      R.map((item: any) => Math.abs(Number(item.points) || 0)),
      R.sum,
    )(data);

    return {
      totalPoints,
      count,
      avgPoints: count > 0 ? totalPoints / count : 0,
      byStatus,
      byType: [
        { type: "positive", points: positivePoints },
        { type: "negative", points: negativePoints },
      ],
    };
  }, [reportData, view]);

  const handleDownload = async (format: "pdf" | "excel" | "html") => {
    const params = new URLSearchParams({
      view,
      level,
      ...(view === "ranking" && { sortBy, order }),
      ...(levelId && { id: levelId }),
      ...(academicYear !== "all" && { academicYear }),
      ...(creditType !== "all" && { type: creditType }),
      ...(status !== "all" && { status }),
      ...(startDate && { startDate }),
      ...(endDate && { endDate }),
      format,
    });
    // The login token is sent in the Authorization header, never in the URL
    // (URLs end up in browser history and server logs).
    const previewTab = format === "html" ? window.open("", "_blank") : null;
    toast({ title: "Report Generation", description: `Your ${format.toUpperCase()} report is being prepared.` });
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
        link.download = `FCS_Report_${level}_${academicYear === "all" ? "all_years" : academicYear}_${Date.now()}.${format === "excel" ? "xlsx" : "pdf"}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e: any) {
      previewTab?.close();
      showAlert("Download Failed", e.message);
    }
  };

  const generateShareLink = async () => {
    setIsSharing(true);
    const params = new URLSearchParams({
      view,
      level,
      ...(view === "ranking" && { sortBy, order }),
      ...(levelId && { id: levelId }),
      ...(academicYear !== "all" && { academicYear }),
      ...(creditType !== "all" && { type: creditType }),
      ...(status !== "all" && { status }),
      ...(startDate && { startDate }),
      ...(endDate && { endDate }),
      format: "pdf",
      share: "true",
    });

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
    setLevel("college");
    setLevelId("");
    setFacultyQuery("");
    setAcademicYear("all");
    setCreditType("all");
    setStatus("all");
    setStartDate("");
    setEndDate("");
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
    const totalRecords = data.length;
    const totalPages = Math.ceil(totalRecords / previewLimit);
    const paginatedData = data.slice((previewPage - 1) * previewLimit, previewPage * previewLimit);

    return (
      <Card className="animate-in fade-in slide-in-from-bottom-4 duration-500 shadow-none border-border ">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b bg-muted/30">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Trophy className="h-4 w-4 text-primary" />
              Faculty Rankings
            </CardTitle>
            <CardDescription className="text-xs">Aggregated credit summary per faculty associate.</CardDescription>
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
                  <th className="p-4 text-caption font-bold text-muted-foreground">Faculty Associate</th>
                  <th className="p-4 text-caption font-bold text-muted-foreground">Department</th>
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
                      Activities{" "}
                      {sortBy === "count" &&
                        (order === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginatedData.map((row, i) => (
                  <tr key={i} className="hover:bg-muted/50 transition-colors">
                    <td className="p-4">
                      <div className="font-bold text-foreground">{row.name}</div>
                      <div className="text-caption text-muted-foreground font-mono uppercase">{row.facultyID}</div>
                    </td>
                    <td className="p-4 text-body text-foreground-2">{row.department}</td>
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
        <CardFooter className="py-3 bg-muted/30 border-t">
          <p className="text-caption text-muted-foreground font-bold text-center w-full">
            Displaying {totalRecords.toLocaleString()} faculty records identified.
          </p>
        </CardFooter>
      </Card>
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
              <CardDescription className="text-caption font-bold">Avg Credit Velocity</CardDescription>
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
                    <th className="p-4 text-caption font-bold text-muted-foreground text-right">Pts</th>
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

  const renderPreview = () => {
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
        <div className="flex items-center gap-2">
          <Button variant="outline" className="font-semibold h-10" onClick={showOverallReport}>
            <LayoutDashboard className="h-4 w-4 mr-2" /> Overall Report
          </Button>
          <Button
            variant="outline"
            className="font-semibold h-10 px-6"
            onClick={generateShareLink}
            disabled={!reportData || isSharing}
          >
            {isSharing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Share2 className="h-4 w-4 mr-2" />}
            Share Report
          </Button>
          <Select onValueChange={(v) => handleDownload(v as any)}>
            <SelectTrigger className="w-[160px] bg-primary text-primary-foreground border-none h-10 font-bold text-caption focus:ring-0">
              <FileDown className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Export Audit" />
            </SelectTrigger>
            <SelectContent className="z-[200]">
              <SelectItem value="pdf">Portable PDF</SelectItem>
              <SelectItem value="excel">Excel Spreadsheet</SelectItem>
              <SelectItem value="html">Interactive Web</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </header>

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
                <label className="text-caption font-bold text-muted-foreground">Scope</label>
                <Select
                  value={level}
                  onValueChange={(v: any) => {
                    setLevel(v);
                    setLevelId("");
                    setFacultyQuery("");
                  }}
                >
                  <SelectTrigger className="bg-muted border-none focus:ring-1 focus:ring-primary h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="college">
                      <LayoutDashboard className="h-4 w-4 mr-2 inline" /> Institution Wide
                    </SelectItem>
                    <SelectItem value="department">
                      <Building2 className="h-4 w-4 mr-2 inline" /> Department Unit
                    </SelectItem>
                    <SelectItem value="faculty">
                      <User className="h-4 w-4 mr-2 inline" /> Individual Member
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {level === "department" && (
                <div className="space-y-2 animate-in slide-in-from-top-2">
                  <label className="text-caption font-bold text-muted-foreground">Select Department</label>
                  <Select value={levelId} onValueChange={setLevelId}>
                    <SelectTrigger className="bg-muted border-none h-11">
                      <SelectValue placeholder="Locate unit..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-80 z-[200]">
                      {Object.entries(colleges).map(([collegeName, departments]) => (
                        <SelectGroup key={collegeName}>
                          <SelectLabel className="text-primary font-bold bg-muted/50 p-2 text-caption">
                            {collegeName}
                          </SelectLabel>
                          {Object.entries(departments).map(([group, courses]) => (
                            <SelectGroup key={group}>
                              {courses.map((course) => (
                                <SelectItem key={course} value={course}>
                                  {course}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {level === "faculty" && (
                <div className="space-y-2 animate-in slide-in-from-top-2 relative" ref={suggestionRef}>
                  <label className="text-caption font-bold text-muted-foreground">Faculty Associate</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search name or ID..."
                      className="pl-9 bg-muted border-none h-11 focus:ring-1 focus:ring-primary"
                      value={facultyQuery}
                      onChange={(e) => {
                        setFacultyQuery(e.target.value);
                        setShowFacultySuggestions(true);
                      }}
                      onFocus={() => setShowFacultySuggestions(true)}
                    />
                    {facultyQuery && (
                      <button
                        onClick={() => {
                          setFacultyQuery("");
                          setLevelId("");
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
                      {filteredFacultySuggestions.length > 0 ? (
                        filteredFacultySuggestions.map((f) => (
                          <button
                            key={f._id}
                            type="button"
                            className="w-full text-left p-3 hover:bg-muted transition-colors border-b last:border-0"
                            onClick={() => {
                              setLevelId(f._id);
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
              )}

              <Separator className="bg-border" />

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Academic Cycle</label>
                <Select value={academicYear} onValueChange={setAcademicYear}>
                  <SelectTrigger className="bg-muted border-none h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[200]">
                    <SelectItem value="all">All academic years (overall)</SelectItem>
                    {availableYears.map((year) => (
                      <SelectItem key={year} value={year}>
                        Academic Year {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-caption text-muted-foreground">
                  Includes every recorded year. Use Overall Report above to clear all other filters.
                </p>
              </div>

              {view === "transactions" && (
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
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-caption font-bold text-muted-foreground">Temporal Range</label>
                <div className="grid grid-cols-1 gap-2">
                  <Input
                    type="date"
                    className="bg-muted border-none text-xs h-10"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                  <Input
                    type="date"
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
              {academicYear === "all"
                ? "Overall report · All academic years"
                : `Academic year report · ${academicYear}`}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {level === "college"
                ? "All institutions"
                : level === "department"
                  ? `Department: ${levelId || "all"}`
                  : `Faculty: ${facultyQuery || "all"}`}
              {startDate || endDate
                ? ` · Date range: ${startDate || "earliest"} to ${endDate || "latest"}`
                : " · Entire history"}
            </p>
          </div>
          {renderPreview()}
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
        </main>
      </div>
    </div>
  );
}
