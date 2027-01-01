// Lab 8. Use alphabetical vertex indices to fix traversal order.
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

enum { V = 5 };
static const char names[] = "ABCDE";
static bool edge[V][V];

static void bfs(size_t start) {
    bool seen[V] = {false};
    size_t q[V], head = 0, tail = 0;
    q[tail++] = start;
    seen[start] = true;
    while (head < tail) {
        size_t u = q[head++];
        printf(" %c", names[u]);
        for (size_t v = 0; v < V; ++v) {
            if (edge[u][v] && !seen[v]) {
                seen[v] = true;
                q[tail++] = v;
            }
        }
    }
}

static void dfs(size_t u, bool seen[]) {
    seen[u] = true;
    printf(" %c", names[u]);
    for (size_t v = 0; v < V; ++v)
        if (edge[u][v] && !seen[v]) dfs(v, seen);
}

int main(void) {
    const size_t links[][2] = {{0,1}, {0,2}, {1,3}, {3,4}, {2,4}};
    for (size_t i = 0; i < sizeof links / sizeof links[0]; ++i) {
        size_t u = links[i][0], v = links[i][1];
        if (u >= V || v >= V) return EXIT_FAILURE;
        edge[u][v] = edge[v][u] = true;
    }
    printf("BFS:");
    bfs(0);
    bool seen[V] = {false};
    printf("\nDFS:");
    dfs(0, seen);
    putchar('\n');
    return EXIT_SUCCESS;
}
