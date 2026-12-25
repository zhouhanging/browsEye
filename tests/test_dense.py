import unittest

import cv2 as cv
import numpy as np

from browseye.dense import load_labels, locate


def fixture(labels):
    image = np.full((800, 1000, 3), 255, np.uint8)
    for i, label in enumerate(labels):
        x = 25 + i % 2 * 470
        y = 75 + i // 2 * 110
        cv.rectangle(image, (x, y), (x + 410, y + 35), (225, 229, 235))
        h, w = label.shape
        image[y - 24 : y - 24 + h, x : x + w] = (255 - label[:, :, None]).astype(
            "uint8"
        )
    return image


class LayoutTests(unittest.TestCase):
    def test_reorder_and_shift(self):
        labels = load_labels()
        frame = fixture(labels[::-1])
        regions = locate(frame, labels)
        self.assertGreater(regions[0].y, regions[-1].y)
        moved = locate(np.roll(frame, 19, axis=0), labels)
        self.assertEqual(moved[0].y, regions[0].y + 19)

    def test_missing_or_duplicate(self):
        labels = load_labels()
        for wrong in [labels[:-1], labels[:-1] + [labels[0]]]:
            with self.assertRaisesRegex(ValueError, "LABEL_MISMATCH"):
                locate(fixture(wrong), labels)
