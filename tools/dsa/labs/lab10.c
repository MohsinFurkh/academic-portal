// Lab 10. Both searches return the first matching index or -1.
#include <stdio.h>
#include <stdlib.h>

static int linear(const int a[], int n, int x) {
    for (int i = 0; i < n; ++i)
        if (a[i] == x) return i;
    return -1;
}

// Requires a sorted array. Find the first element at least x.
static int binary(const int a[], int n, int x) {
    int lo = 0, hi = n;
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] < x) lo = mid + 1;
        else hi = mid;
    }
    return lo < n && a[lo] == x ? lo : -1;
}

int main(void) {
    int a[] = {1, 2, 2, 5, 7};
    int queries[] = {2, 4};
    int n = sizeof a / sizeof a[0];
    for (size_t i = 0; i < sizeof queries / sizeof queries[0]; ++i) {
        int x = queries[i];
        int first = linear(a, n, x);
        int second = binary(a, n, x);
        printf("%d: linear %d, binary %d\n", x, first, second);
        if (first != second) return EXIT_FAILURE;
    }
    return EXIT_SUCCESS;
}
