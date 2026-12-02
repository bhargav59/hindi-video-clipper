import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_LOGO, APP_TITLE, getLoginUrl } from "@/const";
import { useLocation } from "wouter";
import { Loader2, Upload, Zap, Subtitles, Share2 } from "lucide-react";

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      {/* Navigation */}
      <nav className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <img src={APP_LOGO} alt={APP_TITLE} className="w-8 h-8" />
            <h1 className="text-2xl font-bold text-slate-900">{APP_TITLE}</h1>
          </div>
          <div className="flex gap-4">
            {isAuthenticated ? (
              <>
                <Button variant="outline" onClick={() => setLocation("/dashboard")}>
                  Dashboard
                </Button>
                <Button variant="outline" onClick={() => setLocation("/profile")}>
                  Profile
                </Button>
              </>
            ) : (
              <Button onClick={() => (window.location.href = getLoginUrl())}>
                Sign In
              </Button>
            )}
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center mb-16">
          <h2 className="text-5xl font-bold text-slate-900 mb-6">
            Transform Long Videos into Viral Clips
          </h2>
          <p className="text-xl text-slate-600 mb-8 max-w-2xl mx-auto">
            AI-powered video auto-clipper optimized for Hindi and Hinglish content. Create engaging short-form videos with automatic subtitles, highlights, and multi-format exports.
          </p>
          {isAuthenticated ? (
            <Button
              size="lg"
              onClick={() => setLocation("/upload")}
              className="bg-blue-600 hover:bg-blue-700"
            >
              Start Creating
            </Button>
          ) : (
            <Button
              size="lg"
              onClick={() => (window.location.href = getLoginUrl())}
              className="bg-blue-600 hover:bg-blue-700"
            >
              Get Started Free
            </Button>
          )}
        </div>

        {/* Features Grid */}
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-20">
          <Card>
            <CardHeader>
              <Upload className="w-8 h-8 text-blue-600 mb-2" />
              <CardTitle>Easy Upload</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-slate-600">
                Upload your source video securely and start processing.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Zap className="w-8 h-8 text-blue-600 mb-2" />
              <CardTitle>AI-Powered Clips</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-slate-600">
                Automatic highlight detection and clip generation using advanced ML models.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Subtitles className="w-8 h-8 text-blue-600 mb-2" />
              <CardTitle>Smart Subtitles</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-slate-600">
                Auto-generate subtitles in Hindi, Hinglish, and English with perfect timing.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Share2 className="w-8 h-8 text-blue-600 mb-2" />
              <CardTitle>Multi-Format Export</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-slate-600">
                Export optimized for YouTube Shorts, Instagram, TikTok, and more.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Supported Languages */}
        <div className="bg-white rounded-lg p-8 border border-slate-200 mb-20">
          <h3 className="text-2xl font-bold text-slate-900 mb-4">Optimized for Indian Languages</h3>
          <p className="text-slate-600 mb-6">
            Our AI stack is specially tuned for Hindi, Hinglish, and code-mixed speech detection, giving you superior accuracy compared to generic solutions.
          </p>
          <div className="flex flex-wrap gap-3">
            <span className="px-4 py-2 bg-blue-100 text-blue-800 rounded-full font-medium">Hindi (हिंदी)</span>
            <span className="px-4 py-2 bg-blue-100 text-blue-800 rounded-full font-medium">Hinglish (हिंग्लिश)</span>
            <span className="px-4 py-2 bg-blue-100 text-blue-800 rounded-full font-medium">English</span>
            <span className="px-4 py-2 bg-slate-100 text-slate-700 rounded-full font-medium">More languages coming soon</span>
          </div>
        </div>

        {/* CTA Section */}
        <div className="bg-blue-600 rounded-lg p-12 text-center text-white">
          <h3 className="text-3xl font-bold mb-4">Ready to Create?</h3>
          <p className="text-blue-100 mb-8 text-lg">
            Join creators who are already making viral clips with Hindi Video Clipper.
          </p>
          {isAuthenticated ? (
            <Button
              size="lg"
              variant="secondary"
              onClick={() => setLocation("/upload")}
            >
              Upload Your First Video
            </Button>
          ) : (
            <Button
              size="lg"
              variant="secondary"
              onClick={() => (window.location.href = getLoginUrl())}
            >
              Sign Up Now
            </Button>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-300 py-8 mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p>&copy; 2024 {APP_TITLE}. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
