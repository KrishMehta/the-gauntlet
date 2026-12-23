// Offline volume integrator for the moving high-altitude cloud vault.
// Save the scattered sun, ambient and optical depth separately, so the game
// can vary the lighting by direction while the weather moves across it.
//
// clang++ -std=c++17 -O3 -ffast-math clouds.cpp -o .work/clouds
// .work/clouds 4096 .work/clouds.ppm
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <thread>
#include <vector>

namespace {
using std::max;
using std::min;

constexpr float pi = 3.141592653589793f;

struct Vec {
    float x, y, z;

    Vec operator+(Vec a) const { return {x + a.x, y + a.y, z + a.z}; }
    Vec operator*(float k) const { return {x * k, y * k, z * k}; }
};

constexpr Vec sun{.76f, .233f, -.54f};
constexpr float cloudBase = 1.65f, cloudTop = 4.2f;
constexpr unsigned grid = 64, mask = grid - 1;
float hash3d[grid * grid * grid];

float sat(float v) { return std::clamp(v, 0.f, 1.f); }
float smooth(float v) { return v * v * (3.f - 2.f * v); }
float lerp(float a, float b, float t) { return a + (b - a) * t; }

float cell(int x, int y, int z) { return hash3d[((z & mask) * grid + (y & mask)) * grid + (x & mask)]; }

float noise(Vec p) {
    const int x = floorf(p.x), y = floorf(p.y), z = floorf(p.z);
    const float u = smooth(p.x - x), v = smooth(p.y - y), w = smooth(p.z - z);
    const float a0 = lerp(cell(x, y, z), cell(x + 1, y, z), u);
    const float a1 = lerp(cell(x, y + 1, z), cell(x + 1, y + 1, z), u);
    const float b0 = lerp(cell(x, y, z + 1), cell(x + 1, y, z + 1), u);
    const float b1 = lerp(cell(x, y + 1, z + 1), cell(x + 1, y + 1, z + 1), u);
    return lerp(lerp(a0, a1, v), lerp(b0, b1, v), w);
}

Vec turn(Vec p) {
    // Independent orientation of each octave avoids a gridded appearance.
    return {p.y * .8f + p.z * .6f + 1.3f,
            -.8f * p.x + .36f * p.y - .48f * p.z + 3.1f,
            -.6f * p.x - .48f * p.y + .64f * p.z - 10.9f};
}

float density(Vec p, bool quality) {
    // The model lives in km. A light earth curvature prevents a visible
    // horizon cut at low elevations.
    const float h = (p.y - cloudBase + .00014f * (p.x * p.x + p.z * p.z)) / (cloudTop - cloudBase);
    if (h < 0.f || h > 1.f) return 0.f;

    Vec w{p.x + .45f * h, 0.f, p.z - .24f * h};
    float cover = .54f * noise(w * .119f + Vec{2.2f, 17.8f, 20.3f})
                  + .29f * noise(turn(w * .353f))
                  + .17f * noise(turn(turn(w * .776f)));

    // Leave a break in the lee, where the sun shines through the weather.
    const float lee = max(0.f, 1.f - ((w.x - 7.6f) * (w.x - 7.6f) + (w.z + 5.5f) * (w.z + 5.5f)) * .085f);
    cover -= .28f * smooth(lee);

    float profile = .44f * powf(h, 1.75f) + .25f * max(0.f, 1.f - h * 5.f);
    float field = cover - profile - .44f;
    if (field < -.18f) return 0.f;

    w.y = p.y * 1.31f;
    Vec b = turn(w * 1.49f);
    field += .28f * (noise(b) - .5f);
    if (field < -.125f) return 0.f;

    b = turn(b * 2.18f);
    field += .135f * (noise(b) - .5f);
    b = turn(b * 2.27f);
    field += .098f * (noise(b) - .5f);

    if (quality && field > -.082f) {
        b = turn(b * 2.19f);
        field += .07f * (noise(b) - .5f);
        b = turn(b * 2.13f);
        field += .041f * (noise(b) - .5f);
        field += .025f * (noise(turn(b * 2.31f)) - .5f);
    }

    return sat(5.f * field) * sat(h * 11.f);
}

float jitter(unsigned int i) {
    i ^= i >> 16;
    i *= 0x7feb352du;
    i ^= i >> 15;
    i *= 0x846ca68bu;
    i ^= i >> 16;
    return (i >> 8) * (1.f / 16777216.f);
}

Vec trace(Vec ray, float dither) {
    float t0 = cloudBase / max(.015f, ray.y);
    float t1 = min(58.f, cloudTop / max(.015f, ray.y));
    float step = max(.026f, (t1 - t0) * .0055f);
    float T = 1.f, Lsun = 0, Lsky = 0;

    for (float t = t0 + dither * step; t < t1 && T > .004f; t += step) {
        Vec p = ray * t;
        float d = density(p, true);
        if (d < .002f) continue;

        float column = 0.f, s = .024f;
        float distance = .018f;
        for (int i = 0; i < 9; i++) {
            column += s * density(p + sun * distance, false);
            if (column > .67f) break;
            s *= 1.58f;
            distance += s;
        }

        float a = 1.f - expf(-10.5f * step * d);
        float sunlight = .78f * expf(-8.5f * column) + .22f * expf(-2.1f * column);
        float ambient = .28f + .65f * sat((p.y - cloudBase) / 2.f) + .15f * expf(-d * 3.f);
        Lsun += T * a * sunlight;
        Lsky += T * a * ambient;
        T *= 1.f - a;
    }
    return {Lsun, Lsky, 1.f - T};
}

}

int main(int argc, char** argv) {
    if (argc != 3 || atoi(argv[1]) < 32) return 1;
    int width = atoi(argv[1]), height = width / 4;

    std::mt19937 gen(7635);
    for (float& x : hash3d) x = gen() / 4294967296.f;
    std::vector<unsigned char> pixels(width * height * 3);
    std::atomic<int> row{0};
    std::vector<std::thread> pool;

    for (int i = 0; i < 6; i++)
        pool.emplace_back([&] {
            while (true) {
                int y = row++;
                if (y >= height) break;

                float el = (1.f - (y + .5f) / height) * .5f * pi;
                for (int x = 0; x < width; x++) {
                    float az = ((x + .5f) / width - .5f) * 2.f * pi;
                    Vec ray{cosf(el) * sinf(az), sinf(el), -cosf(el) * cosf(az)};
                    unsigned idx = x + width * y;
                    Vec pixel = trace(ray, jitter(idx));

                    pixels[idx * 3 + 0] = 255.f * sat(pixel.x) + .5f;
                    pixels[idx * 3 + 1] = 255.f * sat(pixel.y) + .5f;
                    pixels[idx * 3 + 2] = 255.f * sat(pixel.z) + .5f;
                }
            }
        });

    for (auto& worker : pool) worker.join();

    FILE* output = fopen(argv[2], "wb");
    if (!output) return 2;
    fprintf(output, "P6\n%d %d\n255\n", width, height);
    fwrite(pixels.data(), 1, pixels.size(), output);
    return fclose(output);
}
