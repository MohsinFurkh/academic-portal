// Lab 9. Compare two stable sorts on identical input.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void insertion(int a[], size_t n) {
    for (size_t i = 1; i < n; ++i) {
        int x = a[i];
        size_t j = i;
        while (j && a[j - 1] > x) {
            a[j] = a[j - 1];
            --j;
        }
        a[j] = x;
    }
}

// Sort the half-open interval [lo, hi) using shared scratch space.
static void merge_sort(int a[], int tmp[], size_t lo, size_t hi) {
    if (hi - lo < 2) return;
    size_t mid = lo + (hi - lo) / 2;
    merge_sort(a, tmp, lo, mid);
    merge_sort(a, tmp, mid, hi);
    size_t i = lo, j = mid;
    for (size_t k = lo; k < hi; ++k) {
        if (j == hi || (i < mid && a[i] <= a[j]))
            tmp[k] = a[i++];
        else
            tmp[k] = a[j++];
    }
    for (size_t k = lo; k < hi; ++k) a[k] = tmp[k];
}

static void show(const char *label, const int a[], size_t n) {
    printf("%s:", label);
    for (size_t i = 0; i < n; ++i) printf(" %d", a[i]);
    putchar('\n');
}

int main(void) {
    int a[] = {7, 2, 5, 2, 1};
    enum { N = sizeof a / sizeof a[0] };
    int b[N], tmp[N];
    memcpy(b, a, sizeof a);
    insertion(a, N);
    merge_sort(b, tmp, 0, N);
    show("Insertion", a, N);
    show("Merge", b, N);
    for (size_t i = 0; i < N; ++i)
        if (a[i] != b[i] || (i && a[i - 1] > a[i]))
            return EXIT_FAILURE;
    return EXIT_SUCCESS;
}
