import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Upload } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { toast } from "sonner";

const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;
type VideoContentType = "video/mp4" | "video/webm" | "video/quicktime";
const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

function getVideoContentType(file: File): VideoContentType | undefined {
  if (
    file.type === "video/mp4" ||
    file.type === "video/webm" ||
    file.type === "video/quicktime"
  ) {
    return file.type;
  }
  const extension = file.name.split(".").pop()?.toLowerCase();
  const contentType = extension ? CONTENT_TYPE_BY_EXTENSION[extension] : undefined;
  return contentType === "video/mp4" ||
    contentType === "video/webm" ||
    contentType === "video/quicktime"
    ? contentType
    : undefined;
}

function uploadFile(
  url: string,
  file: File,
  contentType: string,
  onProgress: (progress: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", contentType);
    request.upload.onprogress = event => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
      } else {
        reject(new Error(`Storage upload failed (${request.status})`));
      }
    };
    request.onerror = () => reject(new Error("Storage upload connection failed"));
    request.onabort = () => reject(new Error("Storage upload was cancelled"));
    request.send(file);
  });
}

export default function VideoUpload() {
  const { user, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState<"hi" | "en" | "mix">("hi");
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const createVideoMutation = trpc.video.create.useMutation();
  const requestUploadMutation = trpc.video.requestUpload.useMutation();
  const completeUploadMutation = trpc.video.completeUpload.useMutation();
  const failUploadMutation = trpc.video.failUpload.useMutation();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4">Please sign in</h2>
          <Button onClick={() => setLocation("/")}>Back to Home</Button>
        </div>
      </div>
    );
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error("Please enter a video title");
      return;
    }

    if (!file) {
      toast.error("Please select a video file");
      return;
    }
    const contentType = getVideoContentType(file);
    if (!contentType) {
      toast.error("Please select an MP4, WebM, or QuickTime video");
      return;
    }
    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      toast.error("Video files must be between 1 byte and 2 GB");
      return;
    }

    let videoId: number | undefined;
    setIsUploading(true);
    setUploadProgress(0);
    try {
      const result = await createVideoMutation.mutateAsync({
        title: title.trim(),
        description,
        sourceType: "upload",
        language,
      });
      videoId = result.videoId;
      const upload = await requestUploadMutation.mutateAsync({
        videoId,
        contentType,
        fileSize: file.size,
      });
      await uploadFile(upload.uploadUrl, file, contentType, setUploadProgress);
      await completeUploadMutation.mutateAsync({ videoId });
      toast.success("Video uploaded. Processing has started.");
      setTitle("");
      setDescription("");
      setFile(null);
      setLocation("/dashboard");
    } catch (error) {
      if (videoId !== undefined) {
        try {
          await failUploadMutation.mutateAsync({ videoId });
        } catch (failureError) {
          console.error("Could not mark the failed upload:", failureError);
        }
      }
      toast.error(error instanceof Error ? error.message : "Failed to upload video");
      console.error(error);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <h1 className="text-3xl font-bold text-slate-900">Upload Video</h1>
          <p className="text-slate-600 mt-2">Start creating viral clips from your content</p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Card>
          <CardHeader>
            <CardTitle>Video Details</CardTitle>
            <CardDescription>Provide information about your video</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Title */}
              <div className="space-y-2">
                <Label htmlFor="title">Video Title *</Label>
                <Input
                  id="title"
                  placeholder="Enter video title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Enter video description (optional)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                />
              </div>

              {/* Transcription Language */}
              <div className="space-y-2">
                <Label htmlFor="language">Primary Language</Label>
                <Select
                  value={language}
                  onValueChange={value => {
                    if (value === "hi" || value === "mix" || value === "en") setLanguage(value);
                  }}
                >
                  <SelectTrigger id="language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hi">Hindi (हिंदी)</SelectItem>
                    <SelectItem value="mix">Hinglish/Mixed</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="file">Video File *</Label>
                <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center hover:border-slate-400 transition-colors">
                  <input
                    id="file"
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mov"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <label htmlFor="file" className="cursor-pointer">
                    <Upload className="w-8 h-8 mx-auto mb-2 text-slate-400" />
                    <p className="font-medium text-slate-900">
                      {file ? file.name : "Click to select an MP4, WebM, or MOV file"}
                    </p>
                    <p className="text-sm text-slate-600">Maximum size: 2 GB</p>
                  </label>
                  {isUploading && (
                    <p className="mt-3 text-sm text-blue-700" aria-live="polite">
                      Uploading: {uploadProgress}%
                    </p>
                  )}
                </div>
              </div>

              {/* Submit Button */}
              <div className="flex gap-4 pt-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setLocation("/dashboard")}
                  disabled={isUploading}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="flex-1 bg-blue-600 hover:bg-blue-700"
                  disabled={isUploading}
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    "Upload Video"
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Info Box */}
        <Card className="mt-8 bg-blue-50 border-blue-200">
          <CardHeader>
            <CardTitle className="text-base">Processing Information</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-700 space-y-2">
            <p>
              After uploading, our AI will automatically:
            </p>
            <ul className="list-disc list-inside space-y-1 ml-2">
              <li>Transcribe Hindi, Hinglish, or English speech</li>
              <li>Suggest highlight clips from the transcript</li>
              <li>Generate subtitle files for suggested clips</li>
              <li>Render the selected clips in supported export formats</li>
            </ul>
            <p className="mt-4">
              Processing time depends on video length and service availability.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
