// Lab 7. Linear probing and separate chaining, without deletion.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

enum { M = 7 };
typedef struct { bool used; unsigned key; } Slot;
typedef struct Node { unsigned key; struct Node *next; } Node;

// Return the matching slot, the first vacancy, or M if full.
static size_t probe(const Slot table[], unsigned key) {
    size_t i = key % M;
    for (size_t step = 0; step < M; ++step) {
        if (!table[i].used || table[i].key == key) return i;
        i = (i + 1) % M;
    }
    return M;
}

static bool contains(const Node *p, unsigned key) {
    for (; p; p = p->next)
        if (p->key == key) return true;
    return false;
}

int main(void) {
    unsigned keys[] = {10, 17, 24, 5};
    Slot table[M] = {0};
    Node *heads[M] = {0};
    // One node per input key. The pool lives as long as the table.
    Node pool[sizeof keys / sizeof keys[0]];
    for (size_t i = 0; i < sizeof keys / sizeof keys[0]; ++i) {
        unsigned k = keys[i];
        size_t j = probe(table, k);
        if (j == M) return EXIT_FAILURE;
        if (table[j].used) continue;
        table[j] = (Slot){true, k};
        pool[i] = (Node){k, heads[k % M]};
        heads[k % M] = &pool[i];
    }

    size_t j = probe(table, 24);
    if (j == M || !table[j].used) return EXIT_FAILURE;
    printf("24 at slot %zu\nBucket 3:", j);
    for (Node *p = heads[3]; p; p = p->next)
        printf(" %u", p->key);
    putchar('\n');
    j = probe(table, 31);
    if ((j == M || !table[j].used) && !contains(heads[31 % M], 31))
        puts("31 absent");
    else
        return EXIT_FAILURE;
    return EXIT_SUCCESS;
}
