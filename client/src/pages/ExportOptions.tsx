import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Download, Check } from "lucide-react";
import { useLocation, useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { toast } from "sonner";

const EXPORT_FORMATS = [
  {
    id: "vertical",
    name: "Vertical (9:16)",
    description: "Perfect for Instagram Reels, TikTok",
    resolution: "1080x1920",
  },
  {
    id: "portrait",
    name: "Portrait (4:5)",
    description: "Optimized for Instagram Feed",
    resolution: "1080x1350",
  },
  {
    id: "landscape",
    name: "Landscape (16:9)",
    description: "For YouTube, standard video",
    resolution: "1920x1080",
  },
  {
    id: "shorts",
    name: "YouTube Shorts",
    description: "Optimized for YouTube Shorts",
    resolution: "1080x1920",
  },
  {
    id: "instagram",
    name: "Instagram Story",
    description: "Full-screen Instagram Story",
    resolution: "1080x1920",
  },
  {
    id: "whatsapp",
    name: "WhatsApp Status",
    description: "Optimized for WhatsApp Status",
    resolution: "1080x1920",
  },
  {
    id: "facebook",
    name: "Facebook",
    description: "Optimized for Facebook Feed",
    resolution: "1200x628",
  },
] as const;

type ExportFormat = (typeof EXPORT_FORMATS)[number]["id"];

export default function ExportOptions() {
  const { user, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/clip/:clipId/export");
  const clipId = params?.clipId ? parseInt(params.clipId) : 0;

  const { data: clip, isLoading: clipLoading } = trpc.clip.get.useQuery(
    { clipId },
    { enabled: !!user && clipId > 0 }
  );

  const { data: exports = [] } = trpc.export.listByClip.useQuery(
    { clipId },
    {
      enabled: !!user && clipId > 0,
      refetchInterval: query =>
        query.state.data?.some(item => item.status === "queued" || item.status === "processing")
          ? 3000
          : false,
    }
  );

  const createExportMutation = trpc.export.create.useMutation();
  const [selectedFormats, setSelectedFormats] = useState<ExportFormat[]>([]);
  const [isExporting, setIsExporting] = useState(false);

  if (authLoading || clipLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8" />
      </div>
    );
  }

  if (!user || !clip) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4">Clip not found</h2>
          <Button onClick={() => setLocation("/dashboard")}>Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  const toggleFormat = (format: ExportFormat) => {
    setSelectedFormats((prev) =>
      prev.includes(format) ? prev.filter((f) => f !== format) : [...prev, format]
    );
  };

  const handleExport = async () => {
    if (selectedFormats.length === 0) {
      toast.error("Please select at least one format");
      return;
    }

    setIsExporting(true);

    try {
      for (const format of selectedFormats) {
        await createExportMutation.mutateAsync({
          clipId,
          format,
          resolution: EXPORT_FORMATS.find((f) => f.id === format)?.resolution,
        });
      }

      toast.success(`${selectedFormats.length} export(s) queued successfully!`);
      setSelectedFormats([]);
      // Redirect to dashboard
      setLocation("/dashboard");
    } catch (error) {
      toast.error("Failed to create export. Please try again.");
      console.error(error);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Export Clip</h1>
              <p className="text-slate-600 mt-2">{clip.title}</p>
            </div>
            <Button variant="outline" onClick={() => setLocation("/dashboard")}>
              Back to Dashboard
            </Button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Format Selection */}
        <div className="mb-12">
          <h2 className="text-2xl font-bold text-slate-900 mb-6">Select Export Formats</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {EXPORT_FORMATS.map((format) => (
              <button
                key={format.id}
                onClick={() => toggleFormat(format.id)}
                className={`p-4 rounded-lg border-2 transition-all text-left ${
                  selectedFormats.includes(format.id)
                    ? "border-blue-600 bg-blue-50"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">{format.name}</h3>
                    <p className="text-sm text-slate-600">{format.description}</p>
                  </div>
                  {selectedFormats.includes(format.id) && (
                    <Check className="w-5 h-5 text-blue-600 flex-shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-500">{format.resolution}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Recent Exports */}
        {exports.length > 0 && (
          <div className="mb-12">
            <h2 className="text-2xl font-bold text-slate-900 mb-6">Previous Exports</h2>
            <div className="space-y-4">
              {exports.map((exp) => (
                <Card key={exp.id}>
                  <CardContent className="py-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-slate-900">{exp.format}</p>
                        <p className="text-sm text-slate-600">{exp.resolution}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-medium ${
                            exp.status === "completed"
                              ? "bg-green-100 text-green-800"
                              : exp.status === "processing"
                              ? "bg-yellow-100 text-yellow-800"
                              : exp.status === "failed"
                              ? "bg-red-100 text-red-800"
                              : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {exp.status.charAt(0).toUpperCase() + exp.status.slice(1)}
                        </span>
                        {exp.status === "completed" && exp.fileUrl && (
                          <Button variant="outline" size="sm" asChild>
                            <a href={exp.fileUrl} download>
                              <Download className="w-4 h-4 mr-1" />
                              Download
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-4">
          <Button
            variant="outline"
            onClick={() => setLocation("/dashboard")}
            disabled={isExporting}
          >
            Cancel
          </Button>
          <Button
            className="flex-1 bg-blue-600 hover:bg-blue-700"
            onClick={handleExport}
            disabled={isExporting || selectedFormats.length === 0}
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Creating Exports...
              </>
            ) : (
              <>
                <Download className="w-4 h-4 mr-2" />
                Export {selectedFormats.length > 0 ? `(${selectedFormats.length})` : ""}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
