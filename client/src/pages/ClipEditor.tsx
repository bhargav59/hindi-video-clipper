import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Save, X } from "lucide-react";
import { useLocation, useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export default function ClipEditor() {
  const { user, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/clip/:clipId/edit");
  const clipId = params?.clipId ? parseInt(params.clipId) : 0;

  const { data: clip, isLoading: clipLoading } = trpc.clip.get.useQuery(
    { clipId },
    { enabled: !!user && clipId > 0 }
  );

  const { data: subtitles = [] } = trpc.subtitle.listByClip.useQuery(
    { clipId },
    { enabled: !!user && clipId > 0 }
  );

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(0);
  const [selectedSubtitleLanguage, setSelectedSubtitleLanguage] = useState("hi");
  const [subtitleStyle, setSubtitleStyle] = useState<
    "default" | "bold" | "outline" | "shadow"
  >("default");
  const [isSaving, setIsSaving] = useState(false);
  const updateClipMutation = trpc.clip.update.useMutation();
  const updateSubtitleStyleMutation = trpc.subtitle.updateStyle.useMutation();

  useEffect(() => {
    if (clip) {
      setTitle(clip.title);
      setDescription(clip.description || "");
      setStartTime(clip.startTime);
      setEndTime(clip.endTime);
    }
  }, [clip]);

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

  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    return `${hours.toString().padStart(2, "0")}:${(minutes % 60)
      .toString()
      .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateClipMutation.mutateAsync({
        clipId,
        title,
        description,
        startTime,
        endTime,
      });
      const subtitle = subtitles.find(item => item.language === selectedSubtitleLanguage);
      if (subtitle) {
        await updateSubtitleStyleMutation.mutateAsync({
          subtitleId: subtitle.id,
          style: subtitleStyle,
        });
      }
      toast.success("Clip saved successfully!");
      setLocation("/dashboard");
    } catch (error) {
      toast.error("Failed to save clip");
      console.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Edit Clip</h1>
              <p className="text-slate-600 mt-2">{clip.title}</p>
            </div>
            <Button variant="outline" onClick={() => setLocation("/dashboard")}>
              <X className="w-4 h-4 mr-2" />
              Close
            </Button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Video Preview */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Video Preview</CardTitle>
                <CardDescription>Timeline editor</CardDescription>
              </CardHeader>
              <CardContent>
                <video
                  src={clip.video.url}
                  controls
                  className="w-full rounded-lg bg-slate-900 aspect-video mb-6"
                  aria-label={`Source video for ${clip.title}`}
                />
                <p className="text-xs text-slate-500 mb-4">
                  Source duration: {formatTime((clip.video.duration ?? 0) * 1000)}
                </p>

                {/* Timeline */}
                <div className="space-y-4">
                  <div>
                    <Label className="text-xs text-slate-600">Start Time: {formatTime(startTime)}</Label>
                    <input
                      type="range"
                      min="0"
                      max={Math.max(0, endTime - 1)}
                      value={startTime}
                      onChange={(e) => setStartTime(parseInt(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-slate-600">End Time: {formatTime(endTime)}</Label>
                    <input
                      type="range"
                      min={Math.min(clip.video.duration ? clip.video.duration * 1000 : 0, startTime + 1)}
                      max={(clip.video.duration ?? 0) * 1000}
                      value={endTime}
                      onChange={(e) => setEndTime(parseInt(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Edit Panel */}
          <div className="space-y-6">
            {/* Clip Details */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Clip Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="title">Title</Label>
                  <Input
                    id="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Clip title"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Clip description"
                    rows={3}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Subtitles */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Subtitles</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="subtitle-language">Language</Label>
                  <Select value={selectedSubtitleLanguage} onValueChange={setSelectedSubtitleLanguage}>
                    <SelectTrigger id="subtitle-language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hi">Hindi</SelectItem>
                      <SelectItem value="mix">Hinglish</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="subtitle-style">Style</Label>
                  <Select
                    value={subtitleStyle}
                    onValueChange={value => {
                      switch (value) {
                        case "default":
                        case "bold":
                        case "outline":
                        case "shadow":
                          setSubtitleStyle(value);
                      }
                    }}
                  >
                    <SelectTrigger id="subtitle-style">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">Default</SelectItem>
                      <SelectItem value="bold">Bold</SelectItem>
                      <SelectItem value="outline">Outline</SelectItem>
                      <SelectItem value="shadow">Shadow</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {subtitles.length > 0 && (
                  <div className="text-sm text-slate-600">
                    <p className="font-medium mb-2">Available Subtitles:</p>
                    <ul className="space-y-1">
                      {subtitles.map((sub) => (
                        <li key={sub.id} className="text-xs">
                          {sub.language.toUpperCase()} - {sub.format.toUpperCase()}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Actions */}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setLocation("/dashboard")}
              >
                Cancel
              </Button>
              <Button
                className="flex-1 bg-blue-600 hover:bg-blue-700"
                onClick={handleSave}
                disabled={isSaving || !title.trim() || endTime <= startTime}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Save
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
