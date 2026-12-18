"""Measure temporal discontinuity in a fixed mouth region, sampled at 30 Hz."""
import sys
import numpy as np
from scipy.interpolate import interp1d
from score import read

def measure(name):
    time, clips, crops, signals, _ = read(name)
    pixels = crops[:, 5:-4, 4:-4].astype(float).reshape(len(time), -1)
    # Only evaluate connected speech. Use the same presentation times across
    # browser runs, without assuming that requestAnimationFrame ran at 30 Hz.
    start = next(c['start'] for c in clips if c['kind'] == 'dialog')
    grid = np.arange(start, clips[-1]['end'], 1/30)
    sample = lambda x: interp1d(time, x, axis=0)(grid)
    motor = sample(np.array([row[:3] for row in signals]))
    opening = abs(np.diff(motor[:,0]))
    print('opening peak step, >0.4 count',round(opening.max(),3),sum(opening>.40))
    images = sample(pixels)
    for order in (1,2):
        rms = np.sqrt(np.mean(np.diff(images, n=order, axis=0)**2, axis=1))
        print('mouth pixel difference',order,'p50 / p95 / p99 / max',
              np.quantile(rms,[.5,.95,.99,1]).round(2))
    print('visible range',round(np.sqrt(np.mean(images.var(axis=0))),2))

if __name__ == '__main__':
    for path in sys.argv[1:]:
        measure(path)
