import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Plus } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useState } from "react";

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const videosQuery = trpc.video.list.useQuery(undefined, {
    enabled: !!user,
    refetchInterval: query =>
      query.state.data?.some(video => video.status === "processing" || video.status === "uploading")
        ? 3000
        : false,
  });
  const clipsQuery = trpc.clip.list.useQuery(undefined, {
    enabled: !!user,
  });
  const videos = videosQuery.data ?? [];
  const clips = clipsQuery.data ?? [];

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

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Dashboard</h1>
              <p className="text-slate-600 mt-2">Welcome back, {user.name}!</p>
            </div>
            <Button onClick={() => setLocation("/upload")} className="bg-blue-600 hover:bg-blue-700">
              <Plus className="w-4 h-4 mr-2" />
              Upload Video
            </Button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Videos Section */}
        <div className="mb-12">
          <h2 className="text-2xl font-bold text-slate-900 mb-6">Your Videos</h2>
          {videosQuery.isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin w-8 h-8" />
            </div>
          ) : videosQuery.isError ? (
            <Card role="alert">
              <CardContent className="py-6 text-red-700">
                Could not load your videos: {videosQuery.error.message}
              </CardContent>
            </Card>
          ) : videos.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-slate-600 mb-4">No videos yet. Upload your first video to get started!</p>
                <Button onClick={() => setLocation("/upload")} className="bg-blue-600 hover:bg-blue-700">
                  Upload Video
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {videos.map((video) => (
                <Card key={video.id} className="hover:shadow-lg transition-shadow">
                  <CardHeader>
                    <CardTitle className="text-lg">{video.title}</CardTitle>
                    <CardDescription>
                      {video.duration ? `${Math.round(video.duration / 60)} min` : "Processing..."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-600">Status:</span>
                        <span className={`px-2 py-1 rounded text-xs font-medium ${
                          video.status === "ready" ? "bg-green-100 text-green-800" :
                          video.status === "processing" ? "bg-yellow-100 text-yellow-800" :
                          video.status === "failed" ? "bg-red-100 text-red-800" :
                          "bg-blue-100 text-blue-800"
                        }`}>
                          {video.status.charAt(0).toUpperCase() + video.status.slice(1)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-600">Language:</span>
                        <span className="font-medium">{video.language.toUpperCase()}</span>
                      </div>
                      {video.processingError && (
                        <p className="text-sm text-red-700" role="alert">
                          {video.processingError}
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Clips Section */}
        <div>
          <h2 className="text-2xl font-bold text-slate-900 mb-6">Your Clips</h2>
          {clipsQuery.isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="animate-spin w-8 h-8" />
            </div>
          ) : clipsQuery.isError ? (
            <Card role="alert">
              <CardContent className="py-6 text-red-700">
                Could not load your clips: {clipsQuery.error.message}
              </CardContent>
            </Card>
          ) : clips.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-slate-600 mb-4">No clips yet. Upload a video to generate clips!</p>
                <Button onClick={() => setLocation("/upload")} className="bg-blue-600 hover:bg-blue-700">
                  Upload Video
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {clips.map((clip) => (
                <Card key={clip.id} className="hover:shadow-lg transition-shadow">
                  <CardHeader>
                    <CardTitle className="text-lg">{clip.title}</CardTitle>
                    <CardDescription>
                      {Math.round(clip.duration / 1000)} seconds
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-600">Type:</span>
                        <span className="font-medium">{clip.contentType}</span>
                      </div>
                      {clip.viralityScore && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-600">Virality Score:</span>
                          <span className="font-medium">{clip.viralityScore}</span>
                        </div>
                      )}
                      <div className="flex gap-2 pt-4">
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="flex-1"
                          onClick={() => setLocation(`/clip/${clip.id}/edit`)}
                        >
                          Edit
                        </Button>
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="flex-1"
                          onClick={() => setLocation(`/clip/${clip.id}/export`)}
                        >
                          Export
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
