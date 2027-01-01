// Lab 3. One postfix evaluator with two stack representations.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

enum { LIMIT = 8 };
typedef struct Node { long x; struct Node *next; } Node;
typedef struct {
    bool linked;
    size_t n;
    union { long data[LIMIT]; Node *top; } store;
} Stack;

static bool push(Stack *s, long x) {
    if (s->n == LIMIT) return false;
    if (s->linked) {
        Node *p = malloc(sizeof *p);
        if (!p) return false;
        *p = (Node){x, s->store.top};
        s->store.top = p;
    } else {
        s->store.data[s->n] = x;
    }
    ++s->n;
    return true;
}

// Caller checks the count before each pop.
static long pop(Stack *s) {
    --s->n;
    if (!s->linked) return s->store.data[s->n];
    Node *p = s->store.top;
    long x = p->x;
    s->store.top = p->next;
    free(p);
    return x;
}

// Single digits, * and - only. With at most eight digits the
// absolute value is at most 9^8, which fits in a C long.
static bool evaluate(const char *expr, bool linked, long *out) {
    Stack s = {0};
    s.linked = linked;
    if (linked) s.store.top = NULL;
    unsigned digits = 0;
    bool ok = true;
    for (; *expr && ok; ++expr) {
        char c = *expr;
        if (c == ' ') continue;
        if (c >= '0' && c <= '9') {
            ok = ++digits <= LIMIT && push(&s, c - '0');
        } else if ((c == '*' || c == '-') && s.n >= 2) {
            long right = pop(&s);
            long left = pop(&s);
            ok = push(&s, c == '*' ? left * right : left - right);
        } else {
            ok = false;
        }
    }
    ok = ok && s.n == 1;
    if (ok) *out = pop(&s);
    while (s.n) pop(&s);
    return ok;
}

int main(void) {
    const char *expr = "8 2 3 * -";
    long a, b;
    if (!evaluate(expr, false, &a) || !evaluate(expr, true, &b))
        return EXIT_FAILURE;
    printf("Array stack: %ld\nLinked stack: %ld\n", a, b);
    return a == b ? EXIT_SUCCESS : EXIT_FAILURE;
}
