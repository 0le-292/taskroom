import { createContext } from 'react';

import { berlinToday } from '@/lib/format';

export const BerlinDayContext = createContext(berlinToday(new Date()));
