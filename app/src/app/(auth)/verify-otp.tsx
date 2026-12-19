import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button, ErrorBox, TextField } from '@/components/ui';
import { colors } from '@/theme/colors';

export default function VerifyOtp() {
  const { email, otp: prefill } = useLocalSearchParams<{ email: string; otp?: string }>();
  const { verifyOtp } = useAuth();
  const [otp, setOtp] = useState(prefill ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true); setError('');
    try {
      await verifyOtp(String(email), otp.trim());
      router.replace('/login');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>Verifikasi email</Text>
        <Text style={{ color: colors.textMuted }}>Masukkan kode 6 digit untuk {email}.</Text>
        {error ? <ErrorBox message={error} /> : null}
        <TextField label="Kode OTP" keyboardType="number-pad" maxLength={6} value={otp} onChangeText={setOtp} />
        <Button title="Verifikasi" onPress={submit} loading={busy} disabled={otp.length !== 6} />
      </ScrollView>
    </SafeAreaView>
  );
}
