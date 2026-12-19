import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button, ErrorBox, TextField } from '@/components/ui';
import { colors } from '@/theme/colors';

export default function Register() {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true); setError('');
    try {
      const { otp } = await register(name.trim(), email.trim(), password);
      // `otp` hanya ada bila server berjalan dengan OTP_DEV_ECHO (dev/demo): diisikan otomatis.
      router.push({ pathname: '/verify-otp', params: { email: email.trim(), ...(otp && { otp }) } });
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, maxWidth: 480, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text }}>Buat akun</Text>
        {error ? <ErrorBox message={error} /> : null}
        <TextField label="Nama" value={name} onChangeText={setName} />
        <TextField label="Email" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextField label="Kata sandi (min. 6 karakter)" secureTextEntry value={password} onChangeText={setPassword} />
        <Button title="Daftar" onPress={submit} loading={busy} disabled={!name || !email || password.length < 6} />
      </ScrollView>
    </SafeAreaView>
  );
}
