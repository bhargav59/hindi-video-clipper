import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, LogOut, Save } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export default function UserProfile() {
  const { user, loading: authLoading, logout } = useAuth();
  const [, setLocation] = useLocation();

  const { data: preferences } = trpc.preferences.get.useQuery(undefined, {
    enabled: !!user,
  });

  const updatePreferencesMutation = trpc.preferences.update.useMutation();

  const [preferredLanguage, setPreferredLanguage] = useState("hi");
  const [defaultExportFormat, setDefaultExportFormat] = useState("vertical");
  const [defaultSubtitleLanguage, setDefaultSubtitleLanguage] = useState("hi");
  const [autoGenerateClips, setAutoGenerateClips] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (preferences) {
      setPreferredLanguage(preferences.preferredLanguage);
      setDefaultExportFormat(preferences.defaultExportFormat);
      setDefaultSubtitleLanguage(preferences.defaultSubtitleLanguage);
      setAutoGenerateClips(preferences.autoGenerateClips);
    }
  }, [preferences]);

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

  const handleSavePreferences = async () => {
    setIsSaving(true);
    try {
      await updatePreferencesMutation.mutateAsync({
        preferredLanguage,
        defaultExportFormat,
        defaultSubtitleLanguage,
        autoGenerateClips,
      });
      toast.success("Preferences saved successfully!");
    } catch (error) {
      toast.error("Failed to save preferences");
      console.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setLocation("/");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <h1 className="text-3xl font-bold text-slate-900">Profile Settings</h1>
          <p className="text-slate-600 mt-2">Manage your account and preferences</p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* User Info */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>Account Information</CardTitle>
            <CardDescription>Your account details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-slate-600">Name</Label>
              <p className="text-slate-900 font-medium">{user.name}</p>
            </div>
            <div className="space-y-2">
              <Label className="text-slate-600">Email</Label>
              <p className="text-slate-900 font-medium">{user.email}</p>
            </div>
            <div className="space-y-2">
              <Label className="text-slate-600">Role</Label>
              <p className="text-slate-900 font-medium capitalize">{user.role}</p>
            </div>
            <div className="space-y-2">
              <Label className="text-slate-600">Member Since</Label>
              <p className="text-slate-900 font-medium">
                {new Date(user.createdAt).toLocaleDateString()}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Preferences */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>Preferences</CardTitle>
            <CardDescription>Customize your experience</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Preferred Language */}
            <div className="space-y-2">
              <Label htmlFor="preferred-language">Preferred Language</Label>
              <Select value={preferredLanguage} onValueChange={setPreferredLanguage}>
                <SelectTrigger id="preferred-language">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hi">Hindi (हिंदी)</SelectItem>
                  <SelectItem value="mix">Hinglish (हिंग्लिश)</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Default Export Format */}
            <div className="space-y-2">
              <Label htmlFor="default-export">Default Export Format</Label>
              <Select value={defaultExportFormat} onValueChange={setDefaultExportFormat}>
                <SelectTrigger id="default-export">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vertical">Vertical (9:16)</SelectItem>
                  <SelectItem value="portrait">Portrait (4:5)</SelectItem>
                  <SelectItem value="landscape">Landscape (16:9)</SelectItem>
                  <SelectItem value="shorts">YouTube Shorts</SelectItem>
                  <SelectItem value="instagram">Instagram</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="facebook">Facebook</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Default Subtitle Language */}
            <div className="space-y-2">
              <Label htmlFor="default-subtitle">Default Subtitle Language</Label>
              <Select value={defaultSubtitleLanguage} onValueChange={setDefaultSubtitleLanguage}>
                <SelectTrigger id="default-subtitle">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hi">Hindi</SelectItem>
                  <SelectItem value="mix">Hinglish</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Auto Generate Clips */}
            <div className="flex items-center justify-between py-4 border-t border-slate-200">
              <div>
                <Label htmlFor="auto-generate" className="text-base">Auto-Generate Clips</Label>
                <p className="text-sm text-slate-600 mt-1">
                  Automatically detect and create clips from uploaded videos
                </p>
              </div>
              <input
                id="auto-generate"
                type="checkbox"
                checked={autoGenerateClips}
                onChange={(e) => setAutoGenerateClips(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300"
              />
            </div>

            {/* Save Button */}
            <Button
              onClick={handleSavePreferences}
              disabled={isSaving}
              className="w-full bg-blue-600 hover:bg-blue-700"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Save Preferences
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Danger Zone */}
        <Card className="border-red-200 bg-red-50">
          <CardHeader>
            <CardTitle className="text-red-900">Danger Zone</CardTitle>
            <CardDescription className="text-red-800">
              Irreversible actions
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="destructive"
              onClick={handleLogout}
              className="w-full"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
