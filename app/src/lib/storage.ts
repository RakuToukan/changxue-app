import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// expo-secure-store tidak tersedia di web: pakai localStorage sebagai cadangan.
const web = Platform.OS === 'web';

export const storage = {
  async get(key: string): Promise<string | null> {
    if (web) return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string) {
    if (web) return void localStorage.setItem(key, value);
    await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string) {
    if (web) return void localStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  },
};
