"""Verify score aggregation without a browser."""
import unittest

from lighthouse import check_samples


def sample(performance, *other):
    failures = list(other)
    if performance < 90:
        failures.append("performance")
    return {"performance": performance}, failures, 0, 0


class LighthouseTest(unittest.TestCase):
    def test_single_sample_still_blocks(self):
        self.assertEqual(check_samples([sample(89)]), (89, ["performance"]))

    def test_one_slow_sample_still_counts_towards_the_median(self):
        for scores in [(83, 90, 100), (100, 83, 90), (90, 100, 83)]:
            self.assertEqual(check_samples(list(map(sample, scores))), (90, []))

    def test_repeated_slow_loads_block(self):
        self.assertEqual(check_samples([sample(80), sample(100), sample(89)]), (89, ["performance"]))

    def test_non_timing_failures_always_block(self):
        self.assertEqual(check_samples([sample(83, "seo"), sample(100), sample(100, "llms-txt")]),
                         (100, ["llms-txt", "seo"]))


if __name__ == "__main__":
    unittest.main()
