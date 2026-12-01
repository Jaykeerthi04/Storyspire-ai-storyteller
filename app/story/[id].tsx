import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Story } from '@/types/database';
import {
  speakText,
  pauseSpeech,
  resumeSpeech,
  restartSpeech,
  getAvailableVoices,
  setPreferences,
  isSpeechPaused,
  stopSpeech,
  TTSPreferences,
} from '@/services/tts';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { getImagePromptFromStory } from '@/services/image-brief';
import { generateStoryImage } from '@/services/gemini';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  Heart,
  Trash2,
  Image as ImageIcon,
  Settings,
  X,
  ChevronDown,
  Check,
} from 'lucide-react-native';
import * as Speech from 'expo-speech';
import {
  getDefaultVoiceIdentifier,
  getVoiceLanguageCode,
  getVoiceLocale,
  groupInstalledVoices,
  InstalledVoice,
} from '@/lib/voicePicker';

// Simple Slider Component with markers - optimized for smooth interaction
function Slider({
  value,
  onValueChange,
  minimumValue = 0,
  maximumValue = 1,
  step = 0.01,
  markers,
  isDark,
  style,
}: {
  value: number;
  onValueChange: (value: number) => void;
  minimumValue?: number;
  maximumValue?: number;
  step?: number;
  markers?: number[];
  isDark?: boolean;
  style?: any;
}) {
  const [sliderWidth, setSliderWidth] = useState(0);
  const percentage = ((value - minimumValue) / (maximumValue - minimumValue)) * 100;

  const handlePress = (event: any) => {
    const locationX = event.nativeEvent.locationX;
    if (sliderWidth > 0) {
      const newPercentage = Math.max(0, Math.min(100, (locationX / sliderWidth) * 100));
      const newValue = minimumValue + (newPercentage / 100) * (maximumValue - minimumValue);
      const steppedValue = Math.round(newValue / step) * step;
      const clampedValue = Math.max(minimumValue, Math.min(maximumValue, steppedValue));
      onValueChange(clampedValue);
    }
  };

  const getMarkerPosition = (markerValue: number) => {
    return ((markerValue - minimumValue) / (maximumValue - minimumValue)) * 100;
  };

  return (
    <View style={[{ marginVertical: 8 }, style]}>
      <TouchableOpacity
        activeOpacity={1}
        style={{
          height: 40,
          justifyContent: 'center',
          position: 'relative',
        }}
        onLayout={(e) => setSliderWidth(e.nativeEvent.layout.width)}
        onPress={handlePress}
      >
        <View
          style={{
            height: 4,
            backgroundColor: isDark ? '#1F2937' : '#E5E5EA',
            borderRadius: 2,
            position: 'relative',
          }}
        >
          {/* Markers */}
          {markers && markers.map((marker, index) => {
            const markerPos = getMarkerPosition(marker);
            return (
              <View
                key={index}
                style={{
                  position: 'absolute',
                  left: `${markerPos}%`,
                  top: -2,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: isDark ? '#4B5563' : '#8E8E93',
                  marginLeft: -4,
                }}
              />
            );
          })}
          
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: `${percentage}%`,
              height: 4,
              backgroundColor: '#007AFF',
              borderRadius: 2,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: `${percentage}%`,
              top: -8,
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: '#007AFF',
              marginLeft: -10,
              borderWidth: 2,
              borderColor: '#fff',
            }}
          />
        </View>
      </TouchableOpacity>
      
      {/* Marker labels - properly centered on markers */}
      {markers && (
        <View
          style={{
            width: '100%',
            height: 20,
            position: 'relative',
            marginTop: 4,
          }}
        >
          {markers.map((marker, index) => {
            const markerPos = getMarkerPosition(marker);
            return (
              <Text
                key={index}
                style={{
                  position: 'absolute',
                  left: `${markerPos}%`,
                  fontSize: 10,
                  color: isDark ? '#9CA3AF' : '#8E8E93',
                  textAlign: 'center',
                  width: 28,
                  marginLeft: -14, // Half of width to center on marker
                }}
              >
                {marker}x
              </Text>
            );
          })}
        </View>
      )}
    </View>
  );
}


export default function StoryScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const { isDark } = useTheme();
  const { profile, refreshProfile } = useAuth();
  const [story, setStory] = useState<Story | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  // Each user playback action owns its completion callback. This prevents an
  // invalidated Play promise from clearing the UI after Resume or Restart.
  const ttsRunRef = useRef(0);
  const [error, setError] = useState('');
  const [regenLoading, setRegenLoading] = useState(false);
  const [imageError, setImageError] = useState('');
  const [ttsError, setTtsError] = useState('');
  const [showTTSSettings, setShowTTSSettings] = useState(false);
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<Speech.Voice[]>([]);
  const previewingVoiceRef = useRef<string | null>(null);
  const previewGenerationRef = useRef(0);
  
  // Persist the actual platform identifier. Friendly profiles can map to the
  // same Android fallback voice, making different picker entries ineffective.
  const [ttsVoiceId, setTtsVoiceId] = useState<string | undefined>(undefined);
  const [ttsSpeed, setTtsSpeed] = useState<number>(profile?.tts_rate ?? 1.0);

  useEffect(() => {
    loadStory();
    loadVoices();
    return () => {
      previewGenerationRef.current += 1;
      previewingVoiceRef.current = null;
      void stopSpeech();
    };
  }, [id]);


  useEffect(() => {
    if (profile && availableVoices.length > 0) {
      const voiceId = getDefaultVoiceIdentifier(availableVoices, profile.tts_voice);
      setTtsVoiceId(voiceId);
      setTtsSpeed(profile.tts_rate ?? 1.0);

      // Restore the saved voice before the next playback. Do not interrupt a
      // narration that has already applied a preference change.
      if (!isPlaying && !isPaused) {
        void setPreferences({
          voice: voiceId,
          language: getVoiceLocale(voiceId, availableVoices),
          rate: profile.tts_rate ?? 1.0,
          pitch: profile.tts_pitch ?? 1.0,
        });
      }

      if (profile.tts_voice && voiceId !== profile.tts_voice) {
        setTtsError('Your saved voice is unavailable. Using English instead.');
      }
      
      console.log('[TTS] Loaded preferences from profile:', {
        profileVoiceId: profile.tts_voice,
        restoredVoiceId: voiceId,
        speed: profile.tts_rate ?? 1.0,
        availableVoicesCount: availableVoices?.length || 0,
      });
    }
  }, [profile, availableVoices, isPlaying, isPaused]);

  const loadStory = async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error } = await supabase
        .from('stories')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error('Story not found');

      setStory(data);
    } catch {
      setError('We couldn’t open this story. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const loadVoices = async () => {
    try {
      const voices = await getAvailableVoices();
      setAvailableVoices(voices);
      
      // One-time log of all available voices for debugging
      console.log('[TTS] Available system voices:', voices.map(v => ({
        identifier: v.identifier,
        name: v.name,
        language: v.language,
      })));
      
    } catch (err) {
      console.error('Failed to load voices:', err);
    }
  };

  const saveTTSPreferences = async (voiceId: string | undefined, rate: number) => {
    if (!profile) return;
    try {
      const savedVoiceId = voiceId && availableVoices.some((voice) =>
        voice.identifier === voiceId && getVoiceLanguageCode(voice.language) === 'en'
      )
        ? voiceId
        : undefined;

      console.log('[TTS] Saving preferences:', {
        voiceId: savedVoiceId,
        speed: rate,
      });

      const { error } = await supabase
        .from('profiles')
        .update({
          tts_voice: savedVoiceId ?? null,
          tts_rate: rate,
        })
        .eq('id', profile.id);

      if (!error) {
        await refreshProfile();
        console.log('[TTS] Preferences saved successfully');
      } else {
        console.error('[TTS] Failed to save preferences:', error);
        setTtsError(
          error.code === 'PGRST204'
            ? 'Voice preferences are temporarily unavailable. Please apply the database update, then try again.'
            : 'Voice preferences could not be saved. Please try again.'
        );
      }
    } catch (err) {
      console.error('[TTS] Failed to save TTS preferences:', err);
      setTtsError('Voice preferences could not be saved. Please try again.');
    }
  };

  const applyTTSPreferences = (preferences: TTSPreferences) => {
    const wasActive = isPlaying || isPaused;
    const runId = wasActive ? ++ttsRunRef.current : null;
    if (wasActive) {
      setIsPlaying(true);
      setIsPaused(false);
    }

    // setPreferences updates the service immediately, but its promise resolves
    // when a restarted narration finishes. Keep saving independent of that.
    void setPreferences(preferences)
      .catch(() => setTtsError('Narration could not apply the selected voice. Please try again.'))
      .finally(() => {
        if (runId !== null && runId === ttsRunRef.current) setIsPlaying(false);
      });
  };

  const handlePlay = async () => {
    if (!story) return;
    const runId = ++ttsRunRef.current;
    setTtsError('');
    try {
      // Check the service state as well as UI state so rapid taps cannot start
      // another narration session while a native callback is still settling.
      const servicePaused = isSpeechPaused();
      if (isPaused || servicePaused) {
        setIsPlaying(true);
        setIsPaused(false);
        await resumeSpeech();
        return;
      }

      const preferences: TTSPreferences = {
        voice: ttsVoiceId,
        language: getVoiceLocale(ttsVoiceId, availableVoices),
        rate: ttsSpeed,
        pitch: profile?.tts_pitch ?? 1.0,
      };

      setIsPlaying(true);
      setIsPaused(false);
      await speakText(story.content, preferences);
    } catch {
      if (runId === ttsRunRef.current) {
        setTtsError('Narration is unavailable on this device. Please try again.');
      }
    } finally {
      if (runId === ttsRunRef.current) setIsPlaying(false);
    }
  };

  const handlePause = async () => {
    ++ttsRunRef.current;
    try {
      await pauseSpeech();
      setIsPlaying(false);
      setIsPaused(true);
    } catch {
      setTtsError('Narration could not pause. Please try again.');
    }
  };

  const handleRestart = async () => {
    if (!story) return;
    const runId = ++ttsRunRef.current;
    setTtsError('');
    
    const preferences: TTSPreferences = {
      voice: ttsVoiceId,
      language: getVoiceLocale(ttsVoiceId, availableVoices),
      rate: ttsSpeed,
      pitch: profile?.tts_pitch ?? 1.0,
    };

    setIsPlaying(true);
    setIsPaused(false);
    try {
      await restartSpeech(story.content, preferences);
    } catch {
      if (runId === ttsRunRef.current) {
        setTtsError('Narration could not restart. Please try again.');
      }
    } finally {
      if (runId === ttsRunRef.current) setIsPlaying(false);
    }
  };


  const handleSpeedChange = async (newSpeed: number) => {
    setTtsSpeed(newSpeed);
    const preferences: TTSPreferences = {
      voice: ttsVoiceId,
      language: getVoiceLocale(ttsVoiceId, availableVoices),
      rate: newSpeed,
      pitch: profile?.tts_pitch ?? 1.0,
    };

    // Apply immediately so the next narration and an active narration both use it.
    applyTTSPreferences(preferences);
    await saveTTSPreferences(ttsVoiceId, newSpeed);
  };

  const stopVoicePreview = async () => {
    const wasPreviewing = previewingVoiceRef.current !== null;
    previewGenerationRef.current += 1;
    previewingVoiceRef.current = null;
    setPreviewingVoiceId(null);
    if (!wasPreviewing) return true;

    try {
      await Speech.stop();
      return true;
    } catch (previewError) {
      console.warn('[TTS] Failed to stop voice preview:', previewError);
      setTtsError('The voice preview could not be stopped. Please try again.');
      return false;
    }
  };

  const closeVoicePicker = () => {
    setShowVoicePicker(false);
    void stopVoicePreview();
  };

  const previewVoice = async (voice: InstalledVoice) => {
    if (isPlaying || (isPaused && Platform.OS !== 'android')) {
      setTtsError('Pause story narration before previewing a voice.');
      return;
    }

    const generation = ++previewGenerationRef.current;
    if (previewingVoiceRef.current) {
      previewingVoiceRef.current = null;
      setPreviewingVoiceId(null);
      try {
        await Speech.stop();
      } catch (previewError) {
        console.warn('[TTS] Failed to stop previous voice preview:', previewError);
        if (generation === previewGenerationRef.current) {
          setTtsError('The previous voice preview could not be stopped.');
        }
        return;
      }
    }

    if (generation !== previewGenerationRef.current || !showVoicePicker) return;

    setTtsError('');
    previewingVoiceRef.current = voice.identifier;
    setPreviewingVoiceId(voice.identifier);
    try {
      Speech.speak('This is a preview of this voice.', {
        voice: voice.identifier,
        language: getVoiceLocale(voice.identifier, availableVoices),
        rate: ttsSpeed,
        pitch: profile?.tts_pitch ?? 1.0,
        onDone: () => {
          if (generation !== previewGenerationRef.current) return;
          previewingVoiceRef.current = null;
          setPreviewingVoiceId(null);
        },
        onStopped: () => {
          if (generation !== previewGenerationRef.current) return;
          previewingVoiceRef.current = null;
          setPreviewingVoiceId(null);
        },
        onError: (previewError) => {
          if (generation !== previewGenerationRef.current) return;
          previewingVoiceRef.current = null;
          setPreviewingVoiceId(null);
          console.warn('[TTS] Voice preview failed:', previewError);
          setTtsError('This voice preview could not be played. Try another voice.');
        },
      });
    } catch (previewError) {
      if (generation === previewGenerationRef.current) {
        previewingVoiceRef.current = null;
        setPreviewingVoiceId(null);
        console.warn('[TTS] Voice preview failed to start:', previewError);
        setTtsError('This voice preview could not be played. Try another voice.');
      }
    }
  };

  const handleVoiceSelect = async (voiceId: string) => {
    const selected = availableVoices.find((voice) => voice.identifier === voiceId);
    if (!selected || getVoiceLanguageCode(selected.language) !== 'en') {
      setTtsError('That voice is not available on this device.');
      return;
    }

    const previewStopped = await stopVoicePreview();
    if (!previewStopped) return;
    setTtsVoiceId(voiceId);
    setShowVoicePicker(false);
    const preferences: TTSPreferences = {
      voice: voiceId,
      language: getVoiceLocale(voiceId, availableVoices),
      rate: ttsSpeed,
      pitch: profile?.tts_pitch ?? 1.0,
    };

    // Apply immediately so active narration restarts with this exact voice.
    applyTTSPreferences(preferences);
    await saveTTSPreferences(voiceId, ttsSpeed);
  };

  const toggleFavorite = async () => {
    if (!story) return;

    const { error } = await supabase
      .from('stories')
      .update({ is_favorite: !story.is_favorite })
      .eq('id', story.id);

    if (!error) {
      setStory({ ...story, is_favorite: !story.is_favorite });
    }
  };

  const deleteStory = async () => {
    if (!story) return;

    const { error } = await supabase.from('stories').delete().eq('id', story.id);

    if (!error) {
      router.back();
    }
  };

  const handleRegenerateImage = async () => {
    if (!story) return;
    try {
      setRegenLoading(true);
      setImageError('');

      const style = story.audience_mode === 'child'
        ? 'children book illustration, bright, colorful, friendly, simple shapes, soft lighting'
        : 'cinematic, detailed, high quality, realistic lighting, dramatic composition';

      const fallbackPrompt = `Cover illustration for "${story.title}". Topic: ${story.prompt}. Depict a key moment that matches the story. Style: ${style}. No text.`;
      const derived = await getImagePromptFromStory(story.prompt, story.content, story.audience_mode);
      const imagePrompt = derived || fallbackPrompt;

      // Try Pollinations → Gemini → Stability AI
      const imageUrl = await generateStoryImage(imagePrompt);

      if (!imageUrl) throw new Error('Could not generate an image');

      const { error: dbError } = await supabase
        .from('stories')
        .update({ image_url: imageUrl })
        .eq('id', story.id);

      if (dbError) throw dbError;

      setStory({ ...story, image_url: imageUrl });
    } catch {
      setImageError('We couldn’t make a cover image right now. Your story is still safe—please try again later.');
    } finally {
      setRegenLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centerContainer, isDark && { backgroundColor: '#0B1220' }]}>
        <ActivityIndicator size="large" color={isDark ? '#60A5FA' : '#007AFF'} />
        <Text style={[styles.loadingText, isDark && { color: '#9CA3AF' }]}>Opening your story…</Text>
      </View>
    );
  }

  if (error || !story) {
    return (
      <View style={[styles.centerContainer, isDark && { backgroundColor: '#0B1220' }]}>
        <Text style={[styles.errorText, isDark && { color: '#FCA5A5' }]}>{error || 'Story not found'}</Text>
        <TouchableOpacity style={styles.retryLoadButton} onPress={loadStory}>
          <Text style={styles.retryLoadText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

    const selectedVoice = availableVoices.find((voice) => voice.identifier === ttsVoiceId);
    const voiceGroups = groupInstalledVoices(availableVoices, ttsVoiceId);
    const selectedVoiceGroup = voiceGroups.find((group) =>
      group.voices.some(({ voice }) => voice.identifier === selectedVoice?.identifier)
    );
    const selectedVoiceLabel = selectedVoiceGroup?.voices.find(
      ({ voice }) => voice.identifier === selectedVoice?.identifier
    )?.label;
    const selectedVoiceDisplay = selectedVoice && selectedVoiceGroup && selectedVoiceLabel
      ? `${selectedVoiceGroup.label} · ${selectedVoiceLabel}`
      : 'System default';

  return (
    <View style={[styles.container, isDark && { backgroundColor: '#0B1220' }]}>
      <View style={[styles.header, isDark && { backgroundColor: '#0F172A', borderBottomColor: '#1F2937' }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerButton}>
          <ArrowLeft size={24} color={isDark ? '#60A5FA' : '#007AFF'} />
        </TouchableOpacity>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={toggleFavorite} style={styles.headerButton}>
            <Heart
              size={24}
              color={story.is_favorite ? '#FF3B30' : (isDark ? '#9CA3AF' : '#8E8E93')}
              fill={story.is_favorite ? '#FF3B30' : 'none'}
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={deleteStory} style={styles.headerButton}>
            <Trash2 size={24} color="#FF3B30" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {story.image_url && (
          <Image source={{ uri: story.image_url }} style={styles.image} />
        )}

        {!story.image_url && (
          <View style={[styles.imagePlaceholder, isDark && { backgroundColor: '#172033', borderColor: '#334155' }]}>
            <ImageIcon size={34} color={isDark ? '#60A5FA' : '#6366F1'} />
            <Text style={[styles.imagePlaceholderTitle, isDark && { color: '#E5E7EB' }]}>Your story is ready</Text>
            <Text style={[styles.imagePlaceholderText, isDark && { color: '#9CA3AF' }]}>A cover image is unavailable right now. You can try again whenever you like.</Text>
          </View>
        )}

        {imageError ? (
          <Text style={[styles.imageErrorText, isDark && { color: '#FCA5A5' }]}>{imageError}</Text>
        ) : null}

        <View style={styles.imageActions}>
          <TouchableOpacity
            style={[styles.regenButton, regenLoading && styles.regenButtonDisabled]}
            onPress={handleRegenerateImage}
            disabled={regenLoading}
          >
            {regenLoading ? (
              <View style={styles.regenButtonContent}>
                <ActivityIndicator color="#fff" size="small" />
                <Text style={styles.regenButtonText}>Regenerating...</Text>
              </View>
            ) : (
              <View style={styles.regenButtonContent}>
                <ImageIcon size={20} color="#fff" />
                <Text style={styles.regenButtonText}>Regenerate Image</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.storyHeader}>
          <Text style={[styles.title, isDark && { color: '#F3F4F6' }]}>{story.title}</Text>
          <View style={[styles.badge, isDark && { backgroundColor: '#1E3A5F' }]}>
            <Text style={[styles.badgeText, isDark && { color: '#60A5FA' }]}>
              {story.audience_mode === 'child' ? 'Child Mode' : 'Adult Mode'}
            </Text>
          </View>
        </View>

        <View style={styles.storyContent}>
          {story.content
            .split(/\n\s*\n+/)
            .filter(p => p.trim())
            .map((paragraph, index) => (
              <Text key={index} style={[styles.storyText, isDark && { color: '#E5E7EB' }]}>
                {paragraph.replace(/\n+/g, ' ').trim()}
              </Text>
            ))}
        </View>
      </ScrollView>


      <View style={[styles.controls, isDark && { backgroundColor: '#0F172A', borderTopColor: '#1F2937' }]}>
        <TouchableOpacity
          style={[styles.controlButton, styles.playButton]}
          onPress={isPlaying ? handlePause : handlePlay}
        >
          {isPlaying ? (
            <Pause size={24} color="#fff" />
          ) : (
            <Play size={24} color="#fff" />
          )}
          <Text style={styles.controlButtonText}>
            {isPlaying ? 'Pause' : (isPaused ? 'Resume' : 'Play')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.controlButton, styles.stopButton]}
          onPress={handleRestart}
        >
          <RotateCcw size={24} color="#fff" />
          <Text style={styles.controlButtonText}>Restart</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.controlButton, styles.settingsButton]}
          onPress={() => setShowTTSSettings(true)}
        >
          <Settings size={24} color="#fff" />
        </TouchableOpacity>
      </View>
      {ttsError ? <Text style={[styles.ttsError, isDark && { color: '#FCA5A5', backgroundColor: '#3F1D2A' }]}>{ttsError}</Text> : null}

      {/* TTS Settings Modal */}
      <Modal
        visible={showTTSSettings}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowTTSSettings(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, isDark && { backgroundColor: '#0F172A' }]}>
            <View style={[styles.modalHeader, isDark && { borderBottomColor: '#334155' }]}>
              <Text style={[styles.modalTitle, isDark && { color: '#F3F4F6' }]}>TTS Settings</Text>
              <TouchableOpacity onPress={() => setShowTTSSettings(false)}>
                <X size={24} color={isDark ? '#9CA3AF' : '#8E8E93'} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody}>
              {/* Voice Picker */}
              <View style={styles.settingSection}>
                <Text style={[styles.settingLabel, isDark && { color: '#F3F4F6' }]}>Voice</Text>
                <TouchableOpacity
                  style={[styles.voicePicker, isDark && { backgroundColor: '#1E293B', borderColor: '#334155' }]}
                  onPress={() => {
                    setTtsError('');
                    setShowVoicePicker(true);
                  }}
                >
                  <Text style={[styles.voicePickerText, isDark && { color: '#E5E7EB' }]}>
                    {selectedVoiceDisplay}
                  </Text>
                  <ChevronDown size={20} color={isDark ? '#9CA3AF' : '#8E8E93'} />
                </TouchableOpacity>
              </View>

              {/* Speed Slider */}
              <View style={styles.settingSection}>
                <View style={styles.settingRow}>
                  <Text style={[styles.settingLabel, isDark && { color: '#F3F4F6' }]}>Speed</Text>
                  <Text style={[styles.settingValue, isDark && { color: '#9CA3AF' }]}>
                    {ttsSpeed.toFixed(1)}x
                  </Text>
                </View>
                <Slider
                  value={ttsSpeed}
                  onValueChange={handleSpeedChange}
                  minimumValue={0.5}
                  maximumValue={2.5}
                  step={0.1}
                  markers={[0.5, 1.0, 1.5, 2.0, 2.5]}
                  isDark={isDark}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Voice Picker Modal */}
      <Modal
        visible={showVoicePicker}
        animationType="slide"
        transparent={true}
        statusBarTranslucent
        onRequestClose={closeVoicePicker}
      >
        <View style={styles.voicePickerOverlay}>
          <TouchableOpacity
            style={styles.voicePickerBackdrop}
            activeOpacity={1}
            onPress={closeVoicePicker}
            accessibilityLabel="Close voice picker"
          />
          <View
            style={[
              styles.voicePickerSheet,
              { maxHeight: Math.min(760, windowHeight * 0.92) },
              isDark && { backgroundColor: '#0F172A' },
            ]}
          >
            <View style={styles.voiceSheetHandle} />
            <View style={styles.voiceSheetHeader}>
              <View style={styles.voiceSheetHeading}>
                <Text style={[styles.voiceSheetTitle, isDark && { color: '#F3F4F6' }]}>
                  Choose a voice
                </Text>
                <Text style={[styles.voiceSheetSubtitle, isDark && { color: '#9CA3AF' }]}>
                  Installed voices for your device
                </Text>
              </View>
              <TouchableOpacity
                onPress={closeVoicePicker}
                style={[styles.voiceSheetClose, isDark && { backgroundColor: '#1E293B' }]}
                accessibilityRole="button"
                accessibilityLabel="Close voice picker"
              >
                <X size={21} color={isDark ? '#CBD5E1' : '#64748B'} />
              </TouchableOpacity>
            </View>

            {ttsError ? (
              <Text style={[styles.voicePreviewError, isDark && { color: '#FCA5A5' }]}>{ttsError}</Text>
            ) : null}

            <ScrollView
              style={styles.voiceList}
              contentContainerStyle={styles.voiceListContent}
              showsVerticalScrollIndicator={false}
            >
              {voiceGroups.map((group) => (
                <View key={group.key} style={styles.voiceLanguageGroup}>
                  <Text style={[styles.voiceLanguageTitle, isDark && { color: '#F3F4F6' }]}>
                    {group.label}
                  </Text>
                  {group.voices.length === 0 ? (
                    <Text style={[styles.voiceEmptyText, isDark && { color: '#94A3B8' }]}>
                      No installed voices available for this language
                    </Text>
                  ) : null}
                  {group.voices.map(({ voice, label }) => {
                    const isSelected = ttsVoiceId === voice.identifier;
                    const isPreviewing = previewingVoiceId === voice.identifier;
                    return (
                      <View
                        key={voice.identifier}
                        style={[
                          styles.voiceItem,
                          isSelected && styles.voiceItemSelected,
                          isDark && styles.voiceItemDark,
                          isSelected && isDark && styles.voiceItemSelectedDark,
                        ]}
                      >
                        <TouchableOpacity
                          style={styles.voiceItemCopy}
                          onPress={() => handleVoiceSelect(voice.identifier)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                        >
                          <Text style={[
                            styles.voiceItemText,
                            isDark && { color: '#E5E7EB' },
                            isSelected && styles.voiceItemTextSelected,
                            isSelected && isDark && { color: '#BFDBFE' },
                          ]}>
                            {label}
                          </Text>
                          {isSelected ? (
                            <Text style={[styles.voiceItemDescription, isDark && { color: '#BFDBFE' }]}>
                              Currently selected
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                        <View style={styles.voiceItemActions}>
                          {isSelected ? <Check size={19} color="#2563EB" /> : null}
                          <TouchableOpacity
                            style={[
                              styles.voicePreviewButton,
                              isDark && styles.voicePreviewButtonDark,
                              (isPlaying || (isPaused && Platform.OS !== 'android')) && styles.voicePreviewButtonDisabled,
                            ]}
                            onPress={() => void previewVoice(voice)}
                            disabled={isPlaying || (isPaused && Platform.OS !== 'android')}
                            accessibilityRole="button"
                            accessibilityLabel={`Preview ${label}`}
                          >
                            {isPreviewing ? (
                              <ActivityIndicator size="small" color="#2563EB" />
                            ) : (
                              <Play size={16} color={isDark ? '#BFDBFE' : '#2563EB'} fill={isDark ? '#BFDBFE' : '#2563EB'} />
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ))}

              {isPlaying || (isPaused && Platform.OS !== 'android') ? (
                <Text style={[styles.voicePreviewHint, isDark && { color: '#94A3B8' }]}>
                  {isPlaying
                    ? 'Pause story narration before previewing installed voices.'
                    : 'Resume story narration before previewing installed voices.'}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    color: '#6B7280',
    fontSize: 15,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  headerButton: {
    padding: 8,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 16,
  },
  image: {
    width: '100%',
    aspectRatio: 1,
    resizeMode: 'contain',
  },
  imageActions: {
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  imagePlaceholder: {
    margin: 20,
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E0E7FF',
    backgroundColor: '#F5F7FF',
    alignItems: 'center',
  },
  imagePlaceholderTitle: {
    color: '#1F2937',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 10,
  },
  imagePlaceholderText: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
  },
  regenButton: {
    backgroundColor: '#6366F1',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  regenButtonDisabled: {
    opacity: 0.7,
  },
  regenButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  regenButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  imageErrorText: {
    color: '#FF3B30',
    textAlign: 'center',
    marginTop: 12,
  },
  storyHeader: {
    padding: 24,
    paddingBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1C1C1E',
    marginBottom: 12,
  },
  badge: {
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1976D2',
  },
  storyContent: {
    paddingHorizontal: 22,
    paddingBottom: 32,
  },
  storyText: {
    fontSize: 17,
    lineHeight: 29,
    color: '#3C3C43',
    marginBottom: 20,
    textAlign: 'left',
  },
  controls: {
    flexDirection: 'row',
    padding: 16,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
    gap: 12,
  },
  controlButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  playButton: {
    backgroundColor: '#007AFF',
  },
  stopButton: {
    backgroundColor: '#FF3B30',
  },
  settingsButton: {
    backgroundColor: '#6366F1',
    flex: 0,
    minWidth: 50,
  },
  controlButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 16,
    color: '#FF3B30',
    marginBottom: 16,
    textAlign: 'center',
  },
  backButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryLoadButton: {
    borderWidth: 1,
    borderColor: '#007AFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  retryLoadText: {
    color: '#007AFF',
    fontSize: 16,
    fontWeight: '600',
  },
  ttsError: {
    color: '#B91C1C',
    backgroundColor: '#FEF2F2',
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 13,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  voicePickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  voicePickerBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  voicePickerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: 16,
    overflow: 'hidden',
  },
  voiceSheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginTop: 10,
    marginBottom: 5,
  },
  voiceSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 16,
  },
  voiceSheetHeading: {
    flex: 1,
  },
  voiceSheetTitle: {
    color: '#0F172A',
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  voiceSheetSubtitle: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 4,
  },
  voiceSheetClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  voicePreviewError: {
    color: '#B91C1C',
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 22,
    paddingTop: 6,
  },
  voiceList: {
    flexShrink: 1,
  },
  voiceListContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1C1C1E',
  },
  modalBody: {
    padding: 20,
  },
  settingSection: {
    marginBottom: 24,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  settingValue: {
    fontSize: 14,
    color: '#8E8E93',
    fontWeight: '500',
  },
  voicePicker: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  voicePickerText: {
    fontSize: 16,
    color: '#1C1C1E',
  },
  voiceLanguageGroup: {
    marginTop: 18,
  },
  voiceLanguageTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 9,
    letterSpacing: -0.15,
  },
  voiceItem: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginBottom: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  voiceItemSelected: {
    borderColor: '#93C5FD',
    backgroundColor: '#EFF6FF',
  },
  voiceItemDark: {
    borderColor: '#334155',
    backgroundColor: '#172033',
  },
  voiceItemSelectedDark: {
    borderColor: '#3B82F6',
    backgroundColor: '#172B4D',
  },
  voiceItemCopy: {
    flex: 1,
    justifyContent: 'center',
    paddingRight: 10,
  },
  voiceItemText: {
    fontSize: 15,
    color: '#1E293B',
    fontWeight: '600',
  },
  voiceItemTextSelected: {
    color: '#1D4ED8',
  },
  voiceItemDescription: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 3,
  },
  voiceItemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  voicePreviewButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
  },
  voicePreviewButtonDark: {
    backgroundColor: '#1E3A5F',
  },
  voicePreviewButtonDisabled: {
    opacity: 0.45,
  },
  voiceEmptyText: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
  voicePreviewHint: {
    color: '#64748B',
    fontSize: 12,
    textAlign: 'center',
    paddingTop: 12,
  },
});
