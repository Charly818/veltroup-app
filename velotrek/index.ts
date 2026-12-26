import { registerRootComponent } from 'expo';

// Фонове GPS-завдання має бути зареєстроване до запуску інтерфейсу.
import './src/tracker';
import App from './App';

registerRootComponent(App);
