// Lab 6. Bottom-up max-heap construction and extract-max.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

static void down(int a[], size_t n, size_t i) {
    while (i < n / 2) {
        size_t j = 2 * i + 1;
        if (j + 1 < n && a[j + 1] > a[j]) ++j;
        if (a[i] >= a[j]) return;
        int tmp = a[i];
        a[i] = a[j];
        a[j] = tmp;
        i = j;
    }
}

static bool extract_max(int a[], size_t *n, int *out) {
    if (!*n) return false;
    *out = a[0];
    --*n;
    a[0] = a[*n];
    down(a, *n, 0);
    return true;
}

static void show(const char *label, const int a[], size_t n) {
    printf("%s:", label);
    for (size_t i = 0; i < n; ++i) printf(" %d", a[i]);
    putchar('\n');
}

int main(void) {
    int a[] = {4, 10, 3, 5, 1};
    size_t n = sizeof a / sizeof a[0];
    for (size_t i = n / 2; i > 0; --i) down(a, n, i - 1);
    show("Heap", a, n);
    int max;
    if (!extract_max(a, &n, &max)) return EXIT_FAILURE;
    printf("Maximum: %d\n", max);
    show("After", a, n);
    return EXIT_SUCCESS;
}
