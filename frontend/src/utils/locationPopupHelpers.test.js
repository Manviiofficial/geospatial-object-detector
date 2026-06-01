jest.mock('maplibre-gl', () => ({
  __esModule: true,
  default: {
    Popup: jest.fn().mockImplementation(() => ({
      setLngLat: jest.fn().mockReturnThis(),
      setHTML: jest.fn().mockReturnThis(),
      addTo: jest.fn().mockReturnThis(),
    })),
  },
}));

import { fetchPopulationData, getPopulationDisplay, reverseGeocode } from './locationPopupHelpers';

describe('locationPopupHelpers', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.REACT_APP_ASSUMED_POPULATION;
  });

  test('reverseGeocode returns the formatted place details from Geoapify', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            properties: {
              formatted: 'New Delhi, Delhi, India',
              city: 'New Delhi',
              state: 'Delhi',
              country: 'India',
            },
          },
        ],
      }),
    });

    const result = await reverseGeocode(28.6139, 77.209, 'geoapify-test-key');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.geoapify.com/v1/geocode/reverse?lat=28.6139&lon=77.209&apiKey=geoapify-test-key',
      { headers: { Accept: 'application/json' } }
    );
    expect(result).toEqual({
      formatted: 'New Delhi, Delhi, India',
      city: 'New Delhi',
      state: 'Delhi',
      country: 'India',
    });
  });

  test('fetchPopulationData returns the nearest populated place metadata from GeoNames', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        geonames: [
          {
            name: 'Bengaluru',
            adminName1: 'Karnataka',
            countryName: 'India',
            population: 8443675,
            fcode: 'PPLA2',
          },
        ],
      }),
    });

    const result = await fetchPopulationData(12.9716, 77.5946, 'demo-user');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.geonames.org/findNearbyPlaceNameJSON?lat=12.9716&lng=77.5946&username=demo-user',
      { headers: { Accept: 'application/json' } }
    );
    expect(result).toEqual({
      name: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      population: 8443675,
    });
  });

  test('fetchPopulationData treats zero population values as unavailable', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        geonames: [
          {
            name: 'Unknown place',
            adminName1: 'State',
            countryName: 'Country',
            population: 0,
          },
        ],
      }),
    });

    const result = await fetchPopulationData(12.9716, 77.5946, 'demo-user');

    expect(result).toEqual({
      name: 'Unknown place',
      state: 'State',
      country: 'Country',
      population: null,
    });
  });

  test('getPopulationDisplay returns assumed population when live population is unavailable', () => {
    process.env.REACT_APP_ASSUMED_POPULATION = '1234567';

    expect(getPopulationDisplay({ population: null })).toEqual({
      value: 1234567,
      isAssumed: true,
    });
  });
});
